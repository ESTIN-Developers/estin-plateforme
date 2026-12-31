import { Injectable } from '@nestjs/common';
import { ErrorCode } from '@estin/shell-errors';
import { ApiException } from '@estin/shell-nest';
import { toColumn, toDay } from '../common/dates.js';
import { isUniqueViolation, notFound } from '../common/errors.js';
import { escapeLike, skipTake, toPage, type Page } from '../common/pagination.js';
import { fieldError } from '../common/validation.js';
import { MaterielPrismaService, type Db } from '../database/materiel-prisma.service.js';
import { DirectoryClient, type People, type PersonRef } from '../directory/directory.client.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { EquipmentState, MovementType } from '../generated/prisma/enums.js';
import { JournalService } from '../journal/journal.service.js';
import type { CurrentLabMember } from '../lab/decorators.js';
import { requireReference } from '../reference-values/reference-values.service.js';
import { planChange, type Movement } from './equipment-rules.js';

export interface EquipmentInput {
  designation: string;
  reference: string;
  categoryId: string;
  locationId: string;
  state: EquipmentState;
  supplier: string | null | undefined;
  acquiredOn: string | null | undefined;
  currentUserId: string | null | undefined;
}
export type EquipmentPatch = { [K in keyof EquipmentInput]?: EquipmentInput[K] | undefined };

export interface EquipmentQuery {
  q?: string | undefined;
  categoryId?: string | undefined;
  locationId?: string | undefined;
  state?: EquipmentState | undefined;
  supplier?: string | undefined;
  currentUserId?: string | undefined;
  page?: number | undefined;
}

interface Labelled {
  id: string;
  label: string;
}

export interface EquipmentView {
  id: string;
  designation: string;
  reference: string;
  category: Labelled;
  location: Labelled;
  supplier: string | null;
  acquiredOn: string | null;
  state: EquipmentState;
  currentUser: PersonRef | null;
}

export interface MovementView {
  id: string;
  createdAt: string;
  type: MovementType;
  user: PersonRef | null;
  from: string | null;
  to: string | null;
  author: PersonRef;
}

const labelled = { select: { id: true, label: true } } as const;
const WITH_LABELS = { category: labelled, location: labelled } as const;
type Row = Prisma.EquipmentGetPayload<{ include: typeof WITH_LABELS }>;

/** Adresse publique de la plateforme, celle que vise le QR code (US06). */
export const publicUrl = (env: NodeJS.ProcessEnv = process.env): string =>
  (env['MATERIEL_PUBLIC_URL'] ?? 'http://localhost:3000').replace(/\/+$/, '');

@Injectable()
export class EquipmentService {
  constructor(
    private readonly prisma: MaterielPrismaService,
    private readonly directory: DirectoryClient,
    private readonly journal: JournalService,
  ) {}

  async list(query: EquipmentQuery): Promise<Page<EquipmentView>> {
    const contains = query.q
      ? { contains: escapeLike(query.q), mode: 'insensitive' as const }
      : undefined;
    const where: Prisma.EquipmentWhereInput = {
      ...(contains ? { OR: [{ designation: contains }, { reference: contains }] } : {}),
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.locationId ? { locationId: query.locationId } : {}),
      ...(query.state ? { state: query.state } : {}),
      ...(query.supplier ? { supplier: query.supplier } : {}),
      ...(query.currentUserId ? { currentUserId: query.currentUserId } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.equipment.findMany({
        where,
        include: WITH_LABELS,
        orderBy: [{ referenceKey: 'asc' }],
        ...skipTake(query.page),
      }),
      this.prisma.equipment.count({ where }),
    ]);
    const people = await this.directory.resolve(rows.map((row) => row.currentUserId));
    return toPage(
      rows.map((row) => toView(row, people)),
      total,
      query.page,
    );
  }

  /** Fournisseurs et utilisateurs présents dans l'inventaire, pour les listes de filtres. */
  async filterOptions(): Promise<{ suppliers: string[]; users: PersonRef[] }> {
    const [suppliers, users] = await Promise.all([
      this.prisma.equipment.findMany({
        where: { supplier: { not: null } },
        distinct: ['supplier'],
        orderBy: { supplier: 'asc' },
        select: { supplier: true },
      }),
      this.prisma.equipment.findMany({
        where: { currentUserId: { not: null } },
        distinct: ['currentUserId'],
        orderBy: { currentUserId: 'asc' },
        select: { currentUserId: true },
      }),
    ]);
    const ids = users.flatMap((user) => user.currentUserId ?? []);
    const people = await this.directory.resolve(ids);
    return {
      suppliers: suppliers.flatMap((row) => row.supplier ?? []),
      users: ids.map((id) => people.ref(id)),
    };
  }

  async get(id: string): Promise<EquipmentView> {
    const row = await this.prisma.equipment.findUnique({ where: { id }, include: WITH_LABELS });
    if (!row) throw unknownEquipment();
    return toView(row, await this.directory.resolve([row.currentUserId]));
  }

  /** Contenu de l'étiquette. L'adresse porte l'identifiant immuable : modifier la fiche ne la change pas. */
  async label(id: string): Promise<{ reference: string; designation: string; url: string }> {
    const row = await this.prisma.equipment.findUnique({
      where: { id },
      select: { reference: true, designation: true },
    });
    if (!row) throw unknownEquipment();
    return { ...row, url: `${publicUrl()}/materiel/equipements/${id}` };
  }

  async movements(id: string, page?: number): Promise<Page<MovementView>> {
    await this.exists(id);
    const where = { equipmentId: id };
    const [rows, total] = await Promise.all([
      this.prisma.equipmentMovement.findMany({
        where,
        include: { fromLocation: labelled, toLocation: labelled },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...skipTake(page),
      }),
      this.prisma.equipmentMovement.count({ where }),
    ]);
    const people = await this.directory.resolve(rows.flatMap((row) => [row.userId, row.authorId]));
    return toPage(
      rows.map((row) => ({
        id: row.id,
        createdAt: row.createdAt.toISOString(),
        type: row.type,
        user: people.optional(row.userId),
        from: row.fromLocation?.label ?? null,
        to: row.toLocation?.label ?? null,
        author: people.ref(row.authorId),
      })),
      total,
      page,
    );
  }

  async create(actor: CurrentLabMember, input: EquipmentInput): Promise<EquipmentView> {
    const id = await uniqueReference(() =>
      this.prisma.$transaction((tx) => this.createIn(tx, actor, input)),
    );
    return this.get(id);
  }

  /** Création dans une transaction ouverte (aussi utilisée par l'ajout d'une demande livrée). */
  async createIn(tx: Db, actor: CurrentLabMember, input: EquipmentInput): Promise<string> {
    await this.checkLinks(tx, input);
    const plan = planChange(null, {
      state: input.state,
      locationId: input.locationId,
      currentUserId: input.currentUserId ?? null,
    });
    if (!plan.ok) throw fieldError(plan.field, plan.message);
    const created = await tx.equipment.create({
      data: {
        designation: input.designation,
        reference: input.reference,
        referenceKey: referenceKey(input.reference),
        categoryId: input.categoryId,
        supplier: input.supplier ?? null,
        acquiredOn: input.acquiredOn ? toColumn(input.acquiredOn) : null,
        ...plan.next,
      },
      select: { id: true },
    });
    await this.journal.record(tx, {
      actorId: actor.personId,
      action: 'equipment.create',
      object: input.reference,
    });
    await this.recordMovements(tx, actor, created.id, input.reference, plan.movements);
    return created.id;
  }

  async update(actor: CurrentLabMember, id: string, patch: EquipmentPatch): Promise<EquipmentView> {
    await uniqueReference(() =>
      this.prisma.$transaction(async (tx) => {
        const before = await lockEquipment(tx, id);
        // Un utilisateur ou une valeur inchangés ne sont pas revérifiés : un membre désactivé depuis
        // son affectation ne bloque pas la correction d'une désignation.
        await this.checkLinks(tx, {
          categoryId: patch.categoryId,
          locationId: patch.locationId,
          currentUserId:
            patch.currentUserId === before.currentUserId ? undefined : patch.currentUserId,
        });
        const plan = planChange(before, {
          ...(patch.state !== undefined && { state: patch.state }),
          ...(patch.locationId !== undefined && { locationId: patch.locationId }),
          ...(patch.currentUserId !== undefined && { currentUserId: patch.currentUserId }),
        });
        if (!plan.ok) throw fieldError(plan.field, plan.message);

        const reference = patch.reference ?? before.reference;
        const data = {
          ...(patch.designation !== undefined && { designation: patch.designation }),
          ...(patch.reference !== undefined && {
            reference,
            referenceKey: referenceKey(reference),
          }),
          ...(patch.categoryId !== undefined && { categoryId: patch.categoryId }),
          ...(patch.supplier !== undefined && { supplier: patch.supplier }),
          ...(patch.acquiredOn !== undefined && {
            acquiredOn: patch.acquiredOn ? toColumn(patch.acquiredOn) : null,
          }),
        };
        const changed = (Object.keys(data) as (keyof typeof data)[]).filter(
          (key) => key !== 'referenceKey' && String(data[key]) !== String(before[key]),
        );
        await tx.equipment.update({ where: { id }, data: { ...data, ...plan.next } });
        if (changed.length > 0) {
          await this.journal.record(tx, {
            actorId: actor.personId,
            action: 'equipment.update',
            object: reference,
            detail: { fields: changed },
          });
        }
        await this.recordMovements(tx, actor, id, reference, plan.movements);
        await this.recordState(tx, actor, reference, before.state, plan.next.state);
      }),
    );
    return this.get(id);
  }

  /** Change l'état sur décision de maintenance ; le matériel doit déjà être verrouillé. */
  async setState(
    tx: Db,
    actor: CurrentLabMember,
    equipment: { id: string; reference: string; state: EquipmentState },
    state: EquipmentState,
  ): Promise<void> {
    if (state === equipment.state) return;
    await tx.equipment.update({ where: { id: equipment.id }, data: { state } });
    await this.recordState(tx, actor, equipment.reference, equipment.state, state);
  }

  async exists(id: string): Promise<void> {
    if (!(await this.prisma.equipment.findUnique({ where: { id }, select: { id: true } }))) {
      throw unknownEquipment();
    }
  }

  private async recordState(
    tx: Db,
    actor: CurrentLabMember,
    reference: string,
    from: EquipmentState,
    to: EquipmentState,
  ): Promise<void> {
    if (from === to) return;
    await this.journal.record(tx, {
      actorId: actor.personId,
      action: 'equipment.state_change',
      object: reference,
      detail: { from, to },
    });
  }

  private async recordMovements(
    tx: Db,
    actor: CurrentLabMember,
    equipmentId: string,
    reference: string,
    movements: Movement[],
  ): Promise<void> {
    const actions = {
      assignment: 'equipment.assign',
      return: 'equipment.return',
      relocation: 'equipment.relocate',
    } as const;
    for (const movement of movements) {
      await tx.equipmentMovement.create({
        data: { ...movement, equipmentId, authorId: actor.personId },
      });
      await this.journal.record(tx, {
        actorId: actor.personId,
        action: actions[movement.type],
        object: reference,
        ...(movement.userId && { detail: { user: movement.userId } }),
      });
    }
  }

  private async checkLinks(
    tx: Db,
    input: Pick<EquipmentPatch, 'categoryId' | 'locationId' | 'currentUserId'>,
  ): Promise<void> {
    if (input.categoryId) await requireReference(tx, input.categoryId, 'category', 'categoryId');
    if (input.locationId) await requireReference(tx, input.locationId, 'location', 'locationId');
    if (input.currentUserId) await requireMember(tx, input.currentUserId, 'currentUserId');
  }
}

/** Refuse (422) une personne qui n'est pas membre actif du laboratoire. */
export async function requireMember(db: Db, personId: string, field: string): Promise<void> {
  const member = await db.member.findUnique({ where: { personId }, select: { active: true } });
  if (!member?.active) throw fieldError(field, 'Choisissez un membre actif du laboratoire.');
}

/** Ligne du matériel, verrouillée jusqu'à la fin de la transaction. */
export async function lockEquipment(tx: Db, id: string) {
  await tx.$queryRaw`SELECT id FROM materiel.equipment WHERE id = ${id}::uuid FOR UPDATE`;
  const equipment = await tx.equipment.findUnique({ where: { id } });
  if (!equipment) throw unknownEquipment();
  return equipment;
}

const unknownEquipment = () => notFound("Ce matériel n'existe pas.");
const referenceKey = (reference: string): string => reference.toUpperCase();

export async function uniqueReference<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    // Conflit signalé sous le champ (E6) : même forme qu'une erreur de saisie.
    throw ApiException.fromCatalogue(ErrorCode.VALIDATION_FAILED, {
      fields: [{ path: 'reference', rule: 'UNIQUE', message: 'Cette référence existe déjà.' }],
    });
  }
}

const toView = (row: Row, people: People): EquipmentView => ({
  id: row.id,
  designation: row.designation,
  reference: row.reference,
  category: row.category,
  location: row.location,
  supplier: row.supplier,
  acquiredOn: row.acquiredOn && toDay(row.acquiredOn),
  state: row.state,
  currentUser: people.optional(row.currentUserId),
});
