import { Injectable } from '@nestjs/common';
import { addDays, toColumn, toDay, today } from '../common/dates.js';
import { MATERIEL_ERRORS, conflict, notFound } from '../common/errors.js';
import { skipTake, toPage, type Page } from '../common/pagination.js';
import { fieldError } from '../common/validation.js';
import { MaterielPrismaService, type Db } from '../database/materiel-prisma.service.js';
import { DirectoryClient, type PersonRef } from '../directory/directory.client.js';
import { operationalState } from '../equipment/equipment-rules.js';
import { EquipmentService, lockEquipment, requireMember } from '../equipment/equipment.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { InterventionType } from '../generated/prisma/enums.js';
import { JournalService } from '../journal/journal.service.js';
import type { CurrentLabMember } from '../lab/decorators.js';
import { Notifier } from '../notifications/notifier.js';
import { EQUIPMENT_REF, subjectOf, type EquipmentRef } from './anomalies.service.js';
import { dueOf, nextDueOn, type Due } from './maintenance-rules.js';

export interface InterventionInput {
  equipmentId: string;
  anomalyId: string | null | undefined;
  type: InterventionType;
  performedOn: string;
  description: string;
  technicianId: string | null | undefined;
  provider: string | null | undefined;
  equipmentState: 'broken' | 'under_maintenance' | 'operational' | null | undefined;
}

export interface InterventionView {
  id: string;
  equipment: EquipmentRef;
  anomalyId: string | null;
  type: InterventionType;
  performedOn: string;
  description: string;
  /** Membre intervenu, ou organisme externe : l'un ou l'autre. */
  technician: PersonRef | null;
  provider: string | null;
  author: PersonRef;
}

export interface PlanInput {
  equipmentId: string;
  title: string;
  plannedOn: string;
  periodDays: number;
  reminderDays: number | undefined;
}
export interface PlanPatch {
  title?: string | undefined;
  plannedOn?: string | undefined;
  periodDays?: number | undefined;
  reminderDays?: number | undefined;
  active?: boolean | undefined;
}

export interface PlanView {
  id: string;
  equipment: EquipmentRef;
  title: string;
  plannedOn: string;
  periodDays: number;
  reminderDays: number;
  active: boolean;
  due: Due;
  lastCompletedOn: string | null;
}

const PLAN_DETAILS = {
  ...EQUIPMENT_REF,
  completions: { orderBy: [{ createdAt: 'desc' }], take: 1, select: { completedOn: true } },
} as const satisfies Prisma.MaintenancePlanInclude;
type PlanRow = Prisma.MaintenancePlanGetPayload<{ include: typeof PLAN_DETAILS }>;

/** Interventions (US12) et maintenance préventive (US13). */
@Injectable()
export class MaintenanceService {
  constructor(
    private readonly prisma: MaterielPrismaService,
    private readonly directory: DirectoryClient,
    private readonly equipment: EquipmentService,
    private readonly journal: JournalService,
    private readonly notifier: Notifier,
  ) {}

  async interventions(
    filter: { equipmentId?: string | undefined; anomalyId?: string | undefined },
    page?: number,
  ): Promise<Page<InterventionView>> {
    const where = {
      ...(filter.equipmentId ? { equipmentId: filter.equipmentId } : {}),
      ...(filter.anomalyId ? { anomalyId: filter.anomalyId } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.intervention.findMany({
        where,
        include: EQUIPMENT_REF,
        orderBy: [{ performedOn: 'desc' }, { id: 'desc' }],
        ...skipTake(page),
      }),
      this.prisma.intervention.count({ where }),
    ]);
    const people = await this.directory.resolve(
      rows.flatMap((row) => [row.technicianId, row.authorId]),
    );
    return toPage(
      rows.map((row) => ({
        id: row.id,
        equipment: row.equipment,
        anomalyId: row.anomalyId,
        type: row.type,
        performedOn: toDay(row.performedOn),
        description: row.description,
        technician: people.optional(row.technicianId),
        provider: row.provider,
        author: people.ref(row.authorId),
      })),
      total,
      page,
    );
  }

  async intervene(actor: CurrentLabMember, input: InterventionInput): Promise<{ id: string }> {
    const { equipmentState, ...data } = input;
    const technicianId = input.technicianId ?? null;
    const provider = input.provider ?? null;
    if (technicianId === null && provider === null) {
      throw fieldError('technicianId', 'Indiquez un membre ou un organisme.', 'REQUIRED');
    }
    if (technicianId !== null && provider !== null) {
      throw fieldError('provider', 'Indiquez un membre ou un organisme, pas les deux.');
    }
    return this.prisma.$transaction(async (tx) => {
      const found = await tx.equipment.findUnique({ where: { id: input.equipmentId } });
      if (!found) throw fieldError('equipmentId', 'Choisissez un équipement de la liste.');
      const equipment = await lockEquipment(tx, input.equipmentId);
      if (technicianId) await requireMember(tx, technicianId, 'technicianId');
      if (input.anomalyId) {
        const anomaly = await tx.anomaly.findUnique({ where: { id: input.anomalyId } });
        if (anomaly?.equipmentId !== equipment.id) {
          throw fieldError('anomalyId', "Cette anomalie ne concerne pas l'équipement choisi.");
        }
      }
      if (equipmentState) {
        if (equipment.state === 'retired') {
          throw fieldError('equipmentState', 'Un équipement réformé garde son état.');
        }
        await this.equipment.setState(
          tx,
          actor,
          equipment,
          equipmentState === 'operational'
            ? operationalState(equipment.currentUserId)
            : equipmentState,
        );
      }
      const intervention = await tx.intervention.create({
        data: {
          ...data,
          anomalyId: input.anomalyId ?? null,
          technicianId,
          provider,
          performedOn: toColumn(input.performedOn),
          authorId: actor.personId,
        },
        select: { id: true },
      });
      await this.journal.record(tx, {
        actorId: actor.personId,
        action: 'intervention.create',
        object: equipment.reference,
        detail: { type: input.type },
      });
      return intervention;
    });
  }

  async plans(page?: number): Promise<Page<PlanView>> {
    const [rows, total] = await Promise.all([
      this.prisma.maintenancePlan.findMany({
        include: PLAN_DETAILS,
        orderBy: [{ active: 'desc' }, { plannedOn: 'asc' }, { id: 'asc' }],
        ...skipTake(page),
      }),
      this.prisma.maintenancePlan.count(),
    ]);
    return toPage(rows.map(toPlanView), total, page);
  }

  async createPlan(actor: CurrentLabMember, input: PlanInput): Promise<PlanView> {
    const row = await this.prisma.$transaction(async (tx) => {
      const equipment = await tx.equipment.findUnique({ where: { id: input.equipmentId } });
      if (!equipment || equipment.state === 'retired') {
        throw fieldError('equipmentId', 'Choisissez un équipement qui n’est pas réformé.');
      }
      await this.journal.record(tx, {
        actorId: actor.personId,
        action: 'maintenance.create',
        object: `${input.title} · ${equipment.reference}`,
      });
      return tx.maintenancePlan.create({
        data: {
          equipmentId: input.equipmentId,
          title: input.title,
          plannedOn: toColumn(input.plannedOn),
          periodDays: input.periodDays,
          ...(input.reminderDays !== undefined && { reminderDays: input.reminderDays }),
        },
        include: PLAN_DETAILS,
      });
    });
    await this.remind();
    return toPlanView(row);
  }

  async updatePlan(actor: CurrentLabMember, id: string, patch: PlanPatch): Promise<PlanView> {
    const row = await this.prisma.$transaction(async (tx) => {
      const plan = await lockPlan(tx, id);
      await this.journal.record(tx, {
        actorId: actor.personId,
        action: 'maintenance.update',
        object: `${plan.title} · ${plan.equipment.reference}`,
        detail: { fields: Object.keys(patch) },
      });
      const { plannedOn, ...rest } = patch;
      return tx.maintenancePlan.update({
        where: { id },
        data: {
          ...(rest as Prisma.MaintenancePlanUpdateInput),
          ...(plannedOn !== undefined && { plannedOn: toColumn(plannedOn) }),
        },
        include: PLAN_DETAILS,
      });
    });
    await this.remind();
    return toPlanView(row);
  }

  /**
   * Marque l'échéance affichée comme effectuée et programme la suivante. `plannedOn` est l'échéance
   * vue par l'utilisateur : un double envoi, ou deux responsables, ne la comptent qu'une fois.
   */
  async complete(
    actor: CurrentLabMember,
    id: string,
    input: { plannedOn: string; completedOn: string },
  ): Promise<PlanView> {
    const row = await this.prisma.$transaction(async (tx) => {
      const plan = await lockPlan(tx, id);
      if (!plan.active || toDay(plan.plannedOn) !== input.plannedOn) {
        throw conflict(
          MATERIEL_ERRORS.INVALID_TRANSITION,
          plan.active
            ? 'Cette échéance est déjà marquée comme effectuée.'
            : 'Cette maintenance est suspendue.',
          { plannedOn: toDay(plan.plannedOn) },
        );
      }
      await tx.maintenanceCompletion.create({
        data: {
          planId: id,
          plannedOn: plan.plannedOn,
          completedOn: toColumn(input.completedOn),
          authorId: actor.personId,
        },
      });
      // Trace dans l'historique des interventions de la fiche (US12).
      await tx.intervention.create({
        data: {
          equipmentId: plan.equipmentId,
          type: 'preventive',
          performedOn: toColumn(input.completedOn),
          description: plan.title,
          technicianId: actor.personId,
          authorId: actor.personId,
        },
      });
      await this.journal.record(tx, {
        actorId: actor.personId,
        action: 'maintenance.complete',
        object: `${plan.title} · ${plan.equipment.reference}`,
      });
      return tx.maintenancePlan.update({
        where: { id },
        data: { plannedOn: toColumn(nextDueOn(input.completedOn, plan.periodDays)) },
        include: PLAN_DETAILS,
      });
    });
    await this.remind();
    return toPlanView(row);
  }

  /**
   * Avis pour chaque échéance entrée dans son délai de rappel, une seule fois par échéance et par
   * destinataire, quel que soit le nombre de passages ou de serveurs.
   */
  async remind(day: string = today()): Promise<number> {
    const plans = await this.prisma.maintenancePlan.findMany({
      where: { active: true, equipment: { state: { not: 'retired' } } },
      include: EQUIPMENT_REF,
    });
    const due = plans.filter((plan) => addDays(toDay(plan.plannedOn), -plan.reminderDays) <= day);
    for (const plan of due) {
      await this.notifier.notifyLeads(this.prisma, {
        type: 'maintenance_due',
        subject: `${plan.title} · ${subjectOf(plan.equipment)}`.slice(0, 250),
        targetId: plan.id,
        dedupeKey: `maintenance:${plan.id}:${toDay(plan.plannedOn)}`,
      });
    }
    return due.length;
  }
}

async function lockPlan(tx: Db, id: string) {
  await tx.$queryRaw`SELECT id FROM materiel.maintenance_plans WHERE id = ${id}::uuid FOR UPDATE`;
  const plan = await tx.maintenancePlan.findUnique({ where: { id }, include: EQUIPMENT_REF });
  if (!plan) throw notFound("Cette maintenance n'existe pas.");
  return plan;
}

const toPlanView = (row: PlanRow): PlanView => {
  const plan = {
    plannedOn: toDay(row.plannedOn),
    reminderDays: row.reminderDays,
    active: row.active,
  };
  return {
    id: row.id,
    equipment: row.equipment,
    title: row.title,
    periodDays: row.periodDays,
    ...plan,
    due: dueOf(plan, today()),
    lastCompletedOn: row.completions[0] ? toDay(row.completions[0].completedOn) : null,
  };
};
