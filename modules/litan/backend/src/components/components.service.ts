import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { LitanPrismaService } from '../database/litan-prisma.service.js';
import { AuditService } from '../common/audit.service.js';
import { handlePrismaError, litanException, notFound, parseOrThrow } from '../common/errors.js';
import { ReferentielService } from '../referentiel/referentiel.service.js';

const createComponentSchema = z.object({
  name: z.string().trim().min(1, 'Le nom est obligatoire.').max(150),
  type: z.string().trim().min(1, 'Le type est obligatoire.').max(100),
  quantity: z.number().int().min(0).default(0),
  minThreshold: z.number().int().min(0).default(0),
  locationId: z.string().trim().nullable().optional(),
});

const updateComponentSchema = z.object({
  name: z.string().trim().min(1).max(150).optional(),
  type: z.string().trim().min(1).max(100).optional(),
  minThreshold: z.number().int().min(0).optional(),
  locationId: z.string().trim().nullable().optional(),
});

const movementSchema = z.object({
  type: z.enum(['IN', 'OUT']),
  reason: z.enum(['LOAN', 'RETURN', 'DISPOSAL', 'RECEIPT', 'ADJUSTMENT']).default('ADJUSTMENT'),
  quantity: z.number().int().positive('La quantité doit être strictement positive.'),
  note: z.string().trim().max(500).optional(),
});

@Injectable()
export class ComponentsService {
  constructor(
    private readonly prisma: LitanPrismaService,
    private readonly audit: AuditService,
    private readonly referentiel: ReferentielService,
  ) {}

  async list(lowStockOnly = false) {
    const items = await this.prisma.component.findMany({
      include: {
        location: { select: { id: true, name: true } },
        _count: { select: { movements: true } },
      },
      orderBy: { name: 'asc' },
    });
    const mapped = items.map((c) => ({
      ...c,
      lowStock: c.quantity <= c.minThreshold,
    }));
    return lowStockOnly ? mapped.filter((c) => c.lowStock) : mapped;
  }

  async create(input: unknown, actorPersonId: string) {
    const data = parseOrThrow(createComponentSchema, input);
    return this.prisma.$transaction(async (tx) => {
      const created = await tx.component.create({
        data: {
          name: data.name,
          type: data.type,
          quantity: data.quantity,
          minThreshold: data.minThreshold,
          locationId: data.locationId || null,
        },
        include: { location: { select: { id: true, name: true } } },
      });
      if (data.quantity > 0) {
        await tx.stockMovement.create({
          data: {
            componentId: created.id,
            type: 'IN',
            reason: 'RECEIPT',
            quantity: data.quantity,
            actorPersonId,
            note: 'Stock initial',
          },
        });
      }
      await this.audit.log(
        {
          actorPersonId,
          action: 'COMPONENT_CREATE',
          entityType: 'Component',
          entityId: created.id,
          payload: { name: created.name, quantity: created.quantity },
        },
        tx,
      );
      return { ...created, lowStock: created.quantity <= created.minThreshold };
    });
  }

  async update(id: string, input: unknown, actorPersonId: string) {
    const data = parseOrThrow(updateComponentSchema, input);
    const existing = await this.prisma.component.findUnique({ where: { id } });
    if (!existing) throw notFound('Component', id);
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.component.update({
        where: { id },
        data,
        include: { location: { select: { id: true, name: true } } },
      });
      await this.audit.log(
        {
          actorPersonId,
          action: 'COMPONENT_UPDATE',
          entityType: 'Component',
          entityId: id,
          payload: data,
        },
        tx,
      );
      return { ...updated, lowStock: updated.quantity <= updated.minThreshold };
    });
  }

  async remove(id: string, actorPersonId: string) {
    const count = await this.prisma.stockMovement.count({ where: { componentId: id } });
    if (count > 0) {
      throw litanException(
        409,
        'COMPONENT_HAS_MOVEMENTS',
        'Impossible de supprimer un composant ayant un historique de mouvements.',
      );
    }
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.component.delete({ where: { id } });
        await this.audit.log(
          { actorPersonId, action: 'COMPONENT_DELETE', entityType: 'Component', entityId: id },
          tx,
        );
      });
      return { deleted: true, id };
    } catch (err) {
      handlePrismaError(err);
    }
  }

  async listMovements(componentId: string) {
    const exists = await this.prisma.component.findUnique({ where: { id: componentId } });
    if (!exists) throw notFound('Component', componentId);
    const movements = await this.prisma.stockMovement.findMany({
      where: { componentId },
      orderBy: { date: 'desc' },
      take: 100,
    });
    const persons = await this.referentiel.resolvePersons(movements.map((m) => m.actorPersonId));
    return movements.map((m) => ({
      ...m,
      actor: persons.get(m.actorPersonId) ?? null,
    }));
  }

  async recordMovement(componentId: string, input: unknown, actorPersonId: string) {
    const data = parseOrThrow(movementSchema, input);
    return this.prisma.$transaction(async (tx) => {
      const comp = await tx.component.findUnique({ where: { id: componentId } });
      if (!comp) throw notFound('Component', componentId);

      const nextQty =
        data.type === 'IN' ? comp.quantity + data.quantity : comp.quantity - data.quantity;
      if (nextQty < 0) {
        throw litanException(
          422,
          'INSUFFICIENT_STOCK',
          `Stock insuffisant (${comp.quantity} disponible, ${data.quantity} demandé).`,
        );
      }

      const now = new Date();
      const movement = await tx.stockMovement.create({
        data: {
          componentId,
          type: data.type,
          reason: data.reason,
          quantity: data.quantity,
          date: now,
          actorPersonId,
          note: data.note ?? null,
        },
      });

      const updated = await tx.component.update({
        where: { id: componentId },
        data: {
          quantity: nextQty,
          entryDate: data.type === 'IN' ? now : comp.entryDate,
          exitDate: data.type === 'OUT' ? now : comp.exitDate,
        },
      });

      await this.audit.log(
        {
          actorPersonId,
          action: `STOCK_${data.type}`,
          entityType: 'Component',
          entityId: componentId,
          payload: { reason: data.reason, quantity: data.quantity, nextQty },
        },
        tx,
      );

      return {
        movement,
        component: { ...updated, lowStock: updated.quantity <= updated.minThreshold },
      };
    });
  }
}
