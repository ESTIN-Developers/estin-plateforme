import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import type { Prisma, RequestStatus } from '../generated/prisma/client.js';
import { LitanPrismaService } from '../database/litan-prisma.service.js';
import { AuditService } from '../common/audit.service.js';
import type { LitanActor } from '../common/litan-access.service.js';
import { litanException, notFound, parseOrThrow } from '../common/errors.js';
import { ReferentielService } from '../referentiel/referentiel.service.js';

const createRequestSchema = z.object({
  type: z.enum(['NEW_EQUIPMENT', 'REPLENISHMENT']),
  itemLabel: z.string().trim().min(2, 'Le libellé est obligatoire.').max(200),
  componentId: z.string().trim().nullable().optional(),
  justification: z.string().trim().min(5, 'Une justification est obligatoire.').max(2000),
  quantity: z.number().int().positive('La quantité doit être positive.'),
});

const transitionSchema = z.object({
  status: z.enum(['APPROVED', 'IN_PROGRESS', 'DELIVERED', 'REJECTED']),
  note: z.string().trim().max(500).optional(),
});

/** Transitions strictes LIT-19 : aucun saut d'étape autorisé. */
const ALLOWED_TRANSITIONS: Record<RequestStatus, readonly RequestStatus[]> = {
  PENDING: ['APPROVED', 'REJECTED'],
  APPROVED: ['IN_PROGRESS', 'REJECTED'],
  IN_PROGRESS: ['DELIVERED'],
  DELIVERED: [],
  REJECTED: [],
};

@Injectable()
export class RequestsService {
  constructor(
    private readonly prisma: LitanPrismaService,
    private readonly audit: AuditService,
    private readonly referentiel: ReferentielService,
  ) {}

  async list(actor: LitanActor, status?: string) {
    const where: Prisma.RequestWhereInput = {};
    if (
      status &&
      ['PENDING', 'APPROVED', 'IN_PROGRESS', 'DELIVERED', 'REJECTED'].includes(status)
    ) {
      where.status = status as RequestStatus;
    }

    if (actor.litanRole !== 'ADMIN' && actor.litanRole !== 'TEAM_LEAD') {
      where.requesterPersonId = actor.personId;
    }

    const items = await this.prisma.request.findMany({
      where,
      include: { component: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    const persons = await this.referentiel.resolvePersons(items.map((r) => r.requesterPersonId));
    return items.map((r) => ({
      ...r,
      requester: persons.get(r.requesterPersonId) ?? null,
    }));
  }

  async create(input: unknown, actor: LitanActor) {
    const data = parseOrThrow(createRequestSchema, input);
    const now = new Date().toISOString();

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.request.create({
        data: {
          requesterPersonId: actor.personId,
          type: data.type,
          itemLabel: data.itemLabel,
          componentId: data.componentId || null,
          justification: data.justification,
          quantity: data.quantity,
          status: 'PENDING',
          statusHistory: [
            { status: 'PENDING', at: now, by: actor.personId, note: 'Création de la demande' },
          ],
        },
        include: { component: { select: { id: true, name: true } } },
      });

      await this.audit.log(
        {
          actorPersonId: actor.personId,
          action: 'REQUEST_CREATE',
          entityType: 'Request',
          entityId: created.id,
          payload: { type: data.type, itemLabel: data.itemLabel, quantity: data.quantity },
        },
        tx,
      );

      return created;
    });
  }

  async transition(id: string, input: unknown, actor: LitanActor) {
    const data = parseOrThrow(transitionSchema, input);
    const existing = await this.prisma.request.findUnique({ where: { id } });
    if (!existing) throw notFound('Request', id);

    const allowed = ALLOWED_TRANSITIONS[existing.status];
    if (!allowed.includes(data.status)) {
      throw litanException(
        422,
        'INVALID_STATUS_TRANSITION',
        `Transition interdite de ${existing.status} vers ${data.status}.`,
      );
    }

    const history = Array.isArray(existing.statusHistory) ? existing.statusHistory : [];
    const nextHistory = [
      ...history,
      {
        status: data.status,
        at: new Date().toISOString(),
        by: actor.personId,
        note: data.note ?? null,
      },
    ];

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.request.update({
        where: { id },
        data: {
          status: data.status,
          statusHistory: nextHistory as Prisma.InputJsonValue,
        },
      });
      await this.audit.log(
        {
          actorPersonId: actor.personId,
          action: 'REQUEST_TRANSITION',
          entityType: 'Request',
          entityId: id,
          payload: { from: existing.status, to: data.status, note: data.note ?? null },
        },
        tx,
      );
      return updated;
    });
  }
}
