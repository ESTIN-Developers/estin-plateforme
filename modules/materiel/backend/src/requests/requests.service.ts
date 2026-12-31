import { Injectable } from '@nestjs/common';
import { MATERIEL_ERRORS, conflict, notFound } from '../common/errors.js';
import { skipTake, toPage, type Page } from '../common/pagination.js';
import { ComponentsService, type ComponentInput } from '../components/components.service.js';
import { MaterielPrismaService, type Db } from '../database/materiel-prisma.service.js';
import { DirectoryClient, type People, type PersonRef } from '../directory/directory.client.js';
import {
  EquipmentService,
  uniqueReference,
  type EquipmentInput,
} from '../equipment/equipment.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { RequestStatus, RequestType } from '../generated/prisma/enums.js';
import type { JournalAction } from '../journal/journal-actions.js';
import { JournalService } from '../journal/journal.service.js';
import type { CurrentLabMember } from '../lab/decorators.js';
import { isLead } from '../lab/lab-roles.js';
import { Notifier } from '../notifications/notifier.js';
import { canMove, isDecision } from './request-rules.js';

export interface RequestInput {
  type: RequestType;
  designation: string;
  quantity: number;
  justification: string;
}

export type IntegrationInput =
  | ({ target: 'equipment' } & EquipmentInput)
  | { target: 'existing_component'; componentId: string; quantity: number }
  | ({ target: 'new_component' } & ComponentInput);

export interface RequestView {
  id: string;
  type: RequestType;
  designation: string;
  quantity: number;
  justification: string;
  requester: PersonRef;
  status: RequestStatus;
  decisionReason: string | null;
  createdAt: string;
  integratedQuantity: number;
  events: { status: RequestStatus; at: string; author: PersonRef; reason: string | null }[];
  integrations: {
    at: string;
    quantity: number;
    equipment: { id: string; reference: string } | null;
    component: { id: string; name: string } | null;
  }[];
}

const DETAILS = {
  events: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
  integrations: {
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    include: {
      equipment: { select: { id: true, reference: true } },
      component: { select: { id: true, name: true } },
    },
  },
} as const satisfies Prisma.SupplyRequestInclude;
type Row = Prisma.SupplyRequestGetPayload<{ include: typeof DETAILS }>;

const ACTIONS: Record<Exclude<RequestStatus, 'pending'>, JournalAction> = {
  approved: 'request.approve',
  refused: 'request.refuse',
  in_progress: 'request.start',
  delivered: 'request.deliver',
};

/** Besoins et demandes internes (US14 à US16). */
@Injectable()
export class RequestsService {
  constructor(
    private readonly prisma: MaterielPrismaService,
    private readonly directory: DirectoryClient,
    private readonly equipment: EquipmentService,
    private readonly components: ComponentsService,
    private readonly journal: JournalService,
    private readonly notifier: Notifier,
  ) {}

  async list(
    filter: { requesterId?: string; status?: RequestStatus | undefined },
    page?: number,
  ): Promise<Page<RequestView>> {
    const where = {
      ...(filter.requesterId ? { requesterId: filter.requesterId } : {}),
      ...(filter.status ? { status: filter.status } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.supplyRequest.findMany({
        where,
        include: DETAILS,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...skipTake(page),
      }),
      this.prisma.supplyRequest.count({ where }),
    ]);
    const people = await this.directory.resolve(rows.flatMap(peopleOf));
    return toPage(
      rows.map((row) => toView(row, people)),
      total,
      page,
    );
  }

  /** Sa propre demande, ou toute demande pour un responsable ; sinon 404. */
  async get(actor: CurrentLabMember, id: string): Promise<RequestView> {
    const row = await this.prisma.supplyRequest.findUnique({ where: { id }, include: DETAILS });
    if (!row || (row.requesterId !== actor.personId && !isLead(actor.role))) throw unknownRequest();
    return toView(row, await this.directory.resolve(peopleOf(row)));
  }

  async create(actor: CurrentLabMember, input: RequestInput): Promise<RequestView> {
    const id = await this.prisma.$transaction(async (tx) => {
      const request = await tx.supplyRequest.create({
        data: {
          ...input,
          requesterId: actor.personId,
          events: { create: { status: 'pending', authorId: actor.personId } },
        },
      });
      await this.journal.record(tx, {
        actorId: actor.personId,
        action: 'request.create',
        object: input.designation,
        detail: { type: input.type, quantity: input.quantity },
      });
      await this.notifier.notifyLeads(
        tx,
        { type: 'request_submitted', subject: input.designation, targetId: request.id },
        actor.personId,
      );
      return request.id;
    });
    return this.get(actor, id);
  }

  /** Décision ou étape suivante, sous verrou : de deux décisions simultanées, une seule passe. */
  async move(
    actor: CurrentLabMember,
    id: string,
    status: Exclude<RequestStatus, 'pending'>,
    reason: string | null = null,
  ): Promise<RequestView> {
    await this.prisma.$transaction(async (tx) => {
      const request = await lockRequest(tx, id);
      if (!canMove(request.status, status)) {
        throw isDecision(status)
          ? conflict(
              MATERIEL_ERRORS.REQUEST_ALREADY_DECIDED,
              'Cette demande a déjà été traitée : elle ne peut pas être décidée une seconde fois.',
              { status: request.status },
            )
          : conflict(
              MATERIEL_ERRORS.INVALID_TRANSITION,
              'Le statut actuel de la demande ne permet pas cette étape.',
              { status: request.status },
            );
      }
      await tx.supplyRequest.update({
        where: { id },
        data: { status, ...(isDecision(status) && { decisionReason: reason }) },
      });
      await tx.requestEvent.create({
        data: { requestId: id, status, authorId: actor.personId, reason },
      });
      await this.journal.record(tx, {
        actorId: actor.personId,
        action: ACTIONS[status],
        object: request.designation,
        // Décision D5 : un responsable peut traiter sa propre demande, le journal le montre.
        ...(request.requesterId === actor.personId && { detail: { ownRequest: true } }),
      });
      if (request.requesterId !== actor.personId) {
        await this.notifier.notify(tx, [request.requesterId], {
          type: 'request_updated',
          subject: request.designation,
          status,
          targetId: id,
        });
      }
    });
    return this.get(actor, id);
  }

  /** Ajoute au matériel ou au stock ce qu'une demande livrée a apporté, sans dépasser sa quantité. */
  async integrate(
    actor: CurrentLabMember,
    id: string,
    input: IntegrationInput,
  ): Promise<RequestView> {
    await uniqueReference(() =>
      this.prisma.$transaction(async (tx) => {
        const request = await lockRequest(tx, id);
        if (request.status !== 'delivered') {
          throw conflict(
            MATERIEL_ERRORS.INVALID_TRANSITION,
            "Seule une demande livrée peut être ajoutée à l'inventaire.",
            { status: request.status },
          );
        }
        const quantity = input.target === 'equipment' ? 1 : input.quantity;
        const remaining = request.quantity - request.integratedQuantity;
        if (quantity > remaining) {
          throw conflict(
            MATERIEL_ERRORS.INTEGRATION_EXCEEDS_REQUEST,
            remaining === 0
              ? "Toute la quantité livrée est déjà dans l'inventaire."
              : `Il reste ${remaining} unité${remaining > 1 ? 's' : ''} à ajouter pour cette demande.`,
            { remaining },
          );
        }
        const added = await this.addToInventory(tx, actor, input);
        await tx.requestIntegration.create({
          data: { requestId: id, quantity, authorId: actor.personId, ...added },
        });
        await tx.supplyRequest.update({
          where: { id },
          data: { integratedQuantity: { increment: quantity } },
        });
        await this.journal.record(tx, {
          actorId: actor.personId,
          action: 'request.integrate',
          object: request.designation,
          detail: { quantity, target: input.target },
        });
      }),
    );
    return this.get(actor, id);
  }

  private async addToInventory(
    tx: Db,
    actor: CurrentLabMember,
    { target, ...input }: IntegrationInput,
  ): Promise<{ equipmentId: string } | { componentId: string }> {
    if (target === 'equipment') {
      return { equipmentId: await this.equipment.createIn(tx, actor, input as EquipmentInput) };
    }
    if (target === 'new_component') {
      const componentId = await this.components.createIn(
        tx,
        actor,
        input as ComponentInput,
        'delivery',
      );
      return { componentId };
    }
    const { componentId, quantity } = input as { componentId: string; quantity: number };
    await this.components.put(tx, actor, componentId, quantity, 'delivery');
    return { componentId };
  }
}

async function lockRequest(tx: Db, id: string) {
  await tx.$queryRaw`SELECT id FROM materiel.requests WHERE id = ${id}::uuid FOR UPDATE`;
  const request = await tx.supplyRequest.findUnique({ where: { id } });
  if (!request) throw unknownRequest();
  return request;
}

const unknownRequest = () => notFound("Cette demande n'existe pas.");
const peopleOf = (row: Row): string[] => [
  row.requesterId,
  ...row.events.map((event) => event.authorId),
];

const toView = (row: Row, people: People): RequestView => ({
  id: row.id,
  type: row.type,
  designation: row.designation,
  quantity: row.quantity,
  justification: row.justification,
  requester: people.ref(row.requesterId),
  status: row.status,
  decisionReason: row.decisionReason,
  createdAt: row.createdAt.toISOString(),
  integratedQuantity: row.integratedQuantity,
  events: row.events.map((event) => ({
    status: event.status,
    at: event.createdAt.toISOString(),
    author: people.ref(event.authorId),
    reason: event.reason,
  })),
  integrations: row.integrations.map((integration) => ({
    at: integration.createdAt.toISOString(),
    quantity: integration.quantity,
    equipment: integration.equipment,
    component: integration.component,
  })),
});
