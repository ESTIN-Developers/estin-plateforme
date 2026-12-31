import { Injectable } from '@nestjs/common';
import { MATERIEL_ERRORS, conflict, notFound } from '../common/errors.js';
import { skipTake, toPage, type Page } from '../common/pagination.js';
import { fieldError } from '../common/validation.js';
import { MaterielPrismaService, type Db } from '../database/materiel-prisma.service.js';
import { DirectoryClient, type People, type PersonRef } from '../directory/directory.client.js';
import { operationalState } from '../equipment/equipment-rules.js';
import { EquipmentService, lockEquipment } from '../equipment/equipment.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { AnomalyStatus, EquipmentState } from '../generated/prisma/enums.js';
import { JournalService } from '../journal/journal.service.js';
import type { CurrentLabMember } from '../lab/decorators.js';
import { isLead } from '../lab/lab-roles.js';
import { Notifier } from '../notifications/notifier.js';

export interface EquipmentRef {
  id: string;
  reference: string;
  designation: string;
  state: EquipmentState;
}

export interface AnomalyView {
  id: string;
  equipment: EquipmentRef;
  description: string;
  reporter: PersonRef;
  status: AnomalyStatus;
  createdAt: string;
  handledBy: PersonRef | null;
  handledAt: string | null;
  resolvedBy: PersonRef | null;
  resolvedAt: string | null;
  resolution: string | null;
}

export const EQUIPMENT_REF = {
  equipment: { select: { id: true, reference: true, designation: true, state: true } },
} as const;
type Row = Prisma.AnomalyGetPayload<{ include: typeof EQUIPMENT_REF }>;

/** Signalements d'anomalie et leur prise en charge (US11, US12). */
@Injectable()
export class AnomaliesService {
  constructor(
    private readonly prisma: MaterielPrismaService,
    private readonly directory: DirectoryClient,
    private readonly equipment: EquipmentService,
    private readonly journal: JournalService,
    private readonly notifier: Notifier,
  ) {}

  async list(
    filter: { reporterId?: string; status?: AnomalyStatus | undefined },
    page?: number,
  ): Promise<Page<AnomalyView>> {
    const where = {
      ...(filter.reporterId ? { reporterId: filter.reporterId } : {}),
      ...(filter.status ? { status: filter.status } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.anomaly.findMany({
        where,
        include: EQUIPMENT_REF,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...skipTake(page),
      }),
      this.prisma.anomaly.count({ where }),
    ]);
    const people = await this.directory.resolve(rows.flatMap(peopleOf));
    return toPage(
      rows.map((row) => toView(row, people)),
      total,
      page,
    );
  }

  /** Son propre signalement, ou tout signalement pour un responsable ; sinon 404. */
  async get(actor: CurrentLabMember, id: string): Promise<AnomalyView> {
    const row = await this.prisma.anomaly.findUnique({ where: { id }, include: EQUIPMENT_REF });
    if (!row || (row.reporterId !== actor.personId && !isLead(actor.role))) throw unknownAnomaly();
    return toView(row, await this.directory.resolve(peopleOf(row)));
  }

  async report(
    actor: CurrentLabMember,
    input: { equipmentId: string; description: string },
  ): Promise<AnomalyView> {
    const id = await this.prisma.$transaction(async (tx) => {
      const equipment = await tx.equipment.findUnique({ where: { id: input.equipmentId } });
      if (!equipment) throw fieldError('equipmentId', 'Choisissez un équipement de la liste.');
      if (equipment.state === 'retired') {
        throw fieldError('equipmentId', 'Cet équipement est réformé.');
      }
      const anomaly = await tx.anomaly.create({ data: { ...input, reporterId: actor.personId } });
      await this.journal.record(tx, {
        actorId: actor.personId,
        action: 'anomaly.report',
        object: equipment.reference,
      });
      await this.notifier.notifyLeads(
        tx,
        { type: 'anomaly_reported', subject: subjectOf(equipment), targetId: anomaly.id },
        actor.personId,
      );
      return anomaly.id;
    });
    return this.get(actor, id);
  }

  /** Prise en charge : le responsable choisit « en panne » ou « en maintenance » (décision D2). */
  async handle(
    actor: CurrentLabMember,
    id: string,
    state: 'broken' | 'under_maintenance',
  ): Promise<AnomalyView> {
    await this.prisma.$transaction(async (tx) => {
      const anomaly = await lockAnomaly(tx, id, 'reported');
      const equipment = await lockEquipment(tx, anomaly.equipmentId);
      await tx.anomaly.update({
        where: { id },
        data: { status: 'in_progress', handledById: actor.personId, handledAt: new Date() },
      });
      if (equipment.state !== 'retired') await this.equipment.setState(tx, actor, equipment, state);
      await this.follow(tx, actor, anomaly, equipment, 'anomaly.handle', 'in_progress');
    });
    return this.get(actor, id);
  }

  /**
   * Résolution : l'équipement redevient utilisable, sauf si une autre anomalie est encore en cours, ou
   * si un responsable lui a donné entre-temps un état qui n'est plus « en panne » ou « en maintenance ».
   */
  async resolve(actor: CurrentLabMember, id: string, resolution: string): Promise<AnomalyView> {
    await this.prisma.$transaction(async (tx) => {
      const anomaly = await lockAnomaly(tx, id, 'in_progress');
      const equipment = await lockEquipment(tx, anomaly.equipmentId);
      await tx.anomaly.update({
        where: { id },
        data: {
          status: 'resolved',
          resolvedById: actor.personId,
          resolvedAt: new Date(),
          resolution,
        },
      });
      const others = await tx.anomaly.count({
        where: { equipmentId: equipment.id, status: 'in_progress' },
      });
      if (others === 0 && ['broken', 'under_maintenance'].includes(equipment.state)) {
        const next = operationalState(equipment.currentUserId);
        await this.equipment.setState(tx, actor, equipment, next);
      }
      await this.follow(tx, actor, anomaly, equipment, 'anomaly.resolve', 'resolved');
    });
    return this.get(actor, id);
  }

  private async follow(
    tx: Db,
    actor: CurrentLabMember,
    anomaly: { id: string; reporterId: string },
    equipment: { reference: string; designation: string },
    action: 'anomaly.handle' | 'anomaly.resolve',
    status: AnomalyStatus,
  ): Promise<void> {
    await this.journal.record(tx, {
      actorId: actor.personId,
      action,
      object: equipment.reference,
    });
    if (anomaly.reporterId === actor.personId) return;
    await this.notifier.notify(tx, [anomaly.reporterId], {
      type: 'anomaly_updated',
      subject: subjectOf(equipment),
      status,
      targetId: anomaly.id,
    });
  }
}

async function lockAnomaly(tx: Db, id: string, expected: AnomalyStatus) {
  await tx.$queryRaw`SELECT id FROM materiel.anomalies WHERE id = ${id}::uuid FOR UPDATE`;
  const anomaly = await tx.anomaly.findUnique({ where: { id } });
  if (!anomaly) throw unknownAnomaly();
  if (anomaly.status !== expected) {
    throw conflict(
      MATERIEL_ERRORS.INVALID_TRANSITION,
      "Le statut actuel de l'anomalie ne permet pas cette étape.",
      { status: anomaly.status },
    );
  }
  return anomaly;
}

const unknownAnomaly = () => notFound("Cette anomalie n'existe pas.");
export const subjectOf = (equipment: { reference: string; designation: string }): string =>
  `${equipment.designation} (${equipment.reference})`;
const peopleOf = (row: Row) => [row.reporterId, row.handledById, row.resolvedById];

const toView = (row: Row, people: People): AnomalyView => ({
  id: row.id,
  equipment: row.equipment,
  description: row.description,
  reporter: people.ref(row.reporterId),
  status: row.status,
  createdAt: row.createdAt.toISOString(),
  handledBy: people.optional(row.handledById),
  handledAt: row.handledAt?.toISOString() ?? null,
  resolvedBy: people.optional(row.resolvedById),
  resolvedAt: row.resolvedAt?.toISOString() ?? null,
  resolution: row.resolution,
});
