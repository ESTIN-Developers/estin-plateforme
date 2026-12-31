import { Injectable } from '@nestjs/common';
import { toColumn, toDay, today } from '../common/dates.js';
import { MATERIEL_ERRORS, conflict, notFound } from '../common/errors.js';
import { escapeLike, skipTake, toPage, type Page } from '../common/pagination.js';
import { MaterielPrismaService, type Db } from '../database/materiel-prisma.service.js';
import { DirectoryClient, type PersonRef } from '../directory/directory.client.js';
import { Prisma } from '../generated/prisma/client.js';
import type { StockMovementType } from '../generated/prisma/enums.js';
import { JournalService } from '../journal/journal.service.js';
import type { CurrentLabMember } from '../lab/decorators.js';
import { Notifier } from '../notifications/notifier.js';
import { requireReference } from '../reference-values/reference-values.service.js';

export interface ComponentInput {
  name: string;
  typeId: string;
  storageId: string;
  quantity: number;
  threshold: number;
  enteredOn: string | undefined;
}
export type ComponentPatch = { [K in keyof ComponentInput]?: ComponentInput[K] | undefined };

export interface ComponentQuery {
  q?: string | undefined;
  typeId?: string | undefined;
  storageId?: string | undefined;
  low?: boolean | undefined;
  page?: number | undefined;
}

export interface ComponentView {
  id: string;
  name: string;
  type: { id: string; label: string };
  storage: { id: string; label: string };
  quantity: number;
  threshold: number;
  /** Quantité inférieure ou égale au seuil (US10). */
  low: boolean;
  enteredOn: string;
  lastExitOn: string | null;
}

export interface StockMovementView {
  id: string;
  createdAt: string;
  type: StockMovementType;
  delta: number;
  quantityAfter: number;
  author: PersonRef;
}

const labelled = { select: { id: true, label: true } } as const;
const WITH_LABELS = { type: labelled, storage: labelled } as const;
type Row = Prisma.ComponentGetPayload<{ include: typeof WITH_LABELS }>;

export const isLow = (component: { quantity: number; threshold: number }): boolean =>
  component.quantity <= component.threshold;

@Injectable()
export class ComponentsService {
  constructor(
    private readonly prisma: MaterielPrismaService,
    private readonly directory: DirectoryClient,
    private readonly journal: JournalService,
    private readonly notifier: Notifier,
  ) {}

  async list(query: ComponentQuery): Promise<Page<ComponentView>> {
    const where: Prisma.ComponentWhereInput = {
      ...(query.q ? { name: { contains: escapeLike(query.q), mode: 'insensitive' } } : {}),
      ...(query.typeId ? { typeId: query.typeId } : {}),
      ...(query.storageId ? { storageId: query.storageId } : {}),
      ...(query.low ? { quantity: { lte: this.prisma.component.fields.threshold } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.component.findMany({
        where,
        include: WITH_LABELS,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        ...skipTake(query.page),
      }),
      this.prisma.component.count({ where }),
    ]);
    return toPage(rows.map(toView), total, query.page);
  }

  async get(id: string): Promise<ComponentView> {
    const row = await this.prisma.component.findUnique({ where: { id }, include: WITH_LABELS });
    if (!row) throw unknownComponent();
    return toView(row);
  }

  async movements(id: string, page?: number): Promise<Page<StockMovementView>> {
    await this.get(id);
    const where = { componentId: id };
    const [rows, total] = await Promise.all([
      this.prisma.stockMovement.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...skipTake(page),
      }),
      this.prisma.stockMovement.count({ where }),
    ]);
    const people = await this.directory.resolve(rows.map((row) => row.authorId));
    return toPage(
      rows.map(({ id: movementId, createdAt, type, delta, quantityAfter, authorId }) => ({
        id: movementId,
        createdAt: createdAt.toISOString(),
        type,
        delta,
        quantityAfter,
        author: people.ref(authorId),
      })),
      total,
      page,
    );
  }

  async create(actor: CurrentLabMember, input: ComponentInput): Promise<ComponentView> {
    const id = await this.prisma.$transaction((tx) => this.createIn(tx, actor, input, 'entry'));
    return this.get(id);
  }

  /** Création dans une transaction ouverte (aussi utilisée par l'ajout d'une demande livrée). */
  async createIn(
    tx: Db,
    actor: CurrentLabMember,
    input: ComponentInput,
    type: 'entry' | 'delivery',
  ): Promise<string> {
    await this.checkLinks(tx, input);
    const component = await tx.component.create({
      data: { ...input, enteredOn: toColumn(input.enteredOn ?? today()) },
    });
    await this.recordStock(tx, actor, component, type, input.quantity);
    await this.journal.record(tx, {
      actorId: actor.personId,
      action: 'component.create',
      object: input.name,
      detail: { quantity: input.quantity },
    });
    return component.id;
  }

  async update(actor: CurrentLabMember, id: string, patch: ComponentPatch): Promise<ComponentView> {
    await this.prisma.$transaction(async (tx) => {
      const before = await lockComponent(tx, id);
      await this.checkLinks(tx, patch);
      const { enteredOn, ...rest } = patch;
      const after = await tx.component.update({
        where: { id },
        data: {
          ...(rest as Prisma.ComponentUncheckedUpdateInput),
          ...(enteredOn !== undefined && { enteredOn: toColumn(enteredOn) }),
        },
      });
      if (after.quantity !== before.quantity) {
        await this.recordStock(tx, actor, after, 'adjustment', after.quantity - before.quantity);
      } else await this.syncAlert(tx, after);
      await this.journal.record(tx, {
        actorId: actor.personId,
        action: 'component.update',
        object: after.name,
        detail: {
          fields: Object.keys(patch),
          ...(after.quantity !== before.quantity && {
            quantity: { from: before.quantity, to: after.quantity },
          }),
        },
      });
    });
    return this.get(id);
  }

  /**
   * Retire du stock, en une seule instruction conditionnelle : PostgreSQL verrouille la ligne et
   * revérifie `quantity >= n` après l'attente. Deux emprunts simultanés ne peuvent pas prendre la même unité.
   */
  async take(tx: Db, actor: CurrentLabMember, id: string, quantity: number): Promise<string> {
    const { count } = await tx.component.updateMany({
      where: { id, quantity: { gte: quantity } },
      data: { quantity: { decrement: quantity }, lastExitOn: toColumn(today()) },
    });
    const component = await tx.component.findUnique({ where: { id } });
    if (!component) throw unknownComponent();
    if (count === 0) {
      const available = component.quantity;
      throw conflict(
        MATERIEL_ERRORS.INSUFFICIENT_STOCK,
        `Stock insuffisant : ${available} unité${available > 1 ? 's' : ''} disponible${available > 1 ? 's' : ''}.`,
        { available },
      );
    }
    await this.recordStock(tx, actor, component, 'loan', -quantity);
    return component.name;
  }

  /** Ajoute au stock (retour d'emprunt ou livraison) ; l'incrément verrouille la ligne. */
  async put(
    tx: Db,
    actor: CurrentLabMember,
    id: string,
    quantity: number,
    type: 'return' | 'delivery',
  ): Promise<string> {
    const { count } = await tx.component.updateMany({
      where: { id, quantity: { lte: 2_147_483_647 - quantity } },
      data: { quantity: { increment: quantity } },
    });
    const component = await tx.component.findUnique({ where: { id } });
    if (!component || count === 0) throw unknownComponent();
    await this.recordStock(tx, actor, component, type, quantity);
    return component.name;
  }

  private async recordStock(
    tx: Db,
    actor: CurrentLabMember,
    component: { id: string; name: string; quantity: number; threshold: number },
    type: StockMovementType,
    delta: number,
  ): Promise<void> {
    await tx.stockMovement.create({
      data: {
        componentId: component.id,
        type,
        delta,
        quantityAfter: component.quantity,
        authorId: actor.personId,
      },
    });
    await this.syncAlert(tx, component);
  }

  /**
   * Une seule alerte tant que le stock reste faible, réarmée dès qu'il repasse au-dessus du seuil
   * (US10). La ligne du composant est verrouillée par l'appelant, et `openKey` est unique.
   */
  private async syncAlert(
    tx: Db,
    component: { id: string; name: string; quantity: number; threshold: number },
  ): Promise<void> {
    const open = await tx.stockAlert.findUnique({ where: { openKey: component.id } });
    if (isLow(component) && !open) {
      await tx.stockAlert.create({
        data: {
          componentId: component.id,
          openKey: component.id,
          quantity: component.quantity,
          threshold: component.threshold,
        },
      });
      await this.notifier.notifyLeads(tx, {
        type: 'low_stock',
        subject: component.name,
        targetId: component.id,
      });
    } else if (!isLow(component) && open) {
      await tx.stockAlert.update({
        where: { id: open.id },
        data: { openKey: null, closedAt: new Date() },
      });
    }
  }

  private async checkLinks(
    tx: Db,
    input: { typeId?: string | undefined; storageId?: string | undefined },
  ): Promise<void> {
    if (input.typeId) await requireReference(tx, input.typeId, 'component_type', 'typeId');
    if (input.storageId) await requireReference(tx, input.storageId, 'storage', 'storageId');
  }
}

async function lockComponent(tx: Db, id: string) {
  await tx.$queryRaw`SELECT id FROM materiel.components WHERE id = ${id}::uuid FOR UPDATE`;
  const component = await tx.component.findUnique({ where: { id } });
  if (!component) throw unknownComponent();
  return component;
}

const unknownComponent = () => notFound("Ce composant n'existe pas.");

const toView = (row: Row): ComponentView => ({
  id: row.id,
  name: row.name,
  type: row.type,
  storage: row.storage,
  quantity: row.quantity,
  threshold: row.threshold,
  low: isLow(row),
  enteredOn: toDay(row.enteredOn),
  lastExitOn: row.lastExitOn && toDay(row.lastExitOn),
});
