import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { LitanPrismaService } from '../database/litan-prisma.service.js';
import { AuditService } from '../common/audit.service.js';
import { litanException, notFound, parseOrThrow } from '../common/errors.js';
import { ReferentielService } from '../referentiel/referentiel.service.js';

const reportFailureSchema = z.object({
  equipmentId: z.string().trim().min(1, 'Le matériel est obligatoire.'),
  description: z.string().trim().min(5, 'Décrivez la panne (5 caractères min.).').max(2000),
  photoUrl: z.string().trim().url().max(500).nullable().optional(),
});

const recordInterventionSchema = z.object({
  equipmentId: z.string().trim().min(1, 'Le matériel est obligatoire.'),
  type: z.enum(['CORRECTIVE', 'PREVENTIVE']),
  date: z.string().datetime().or(z.string().date()).optional(),
  technician: z.string().trim().max(150).nullable().optional(),
  cost: z.number().min(0).nullable().optional(),
  result: z.string().trim().max(2000).nullable().optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  closeImmediately: z.boolean().optional(),
});

const closeInterventionSchema = z.object({
  technician: z.string().trim().max(150).nullable().optional(),
  cost: z.number().min(0).nullable().optional(),
  result: z.string().trim().min(3, 'Le résultat de l’intervention est obligatoire.').max(2000),
});

const createPlanSchema = z.object({
  equipmentId: z.string().trim().min(1, 'Le matériel est obligatoire.'),
  intervalMonths: z.number().int().min(1).max(60),
  nextDueAt: z.string().datetime().or(z.string().date()),
});

const updatePlanSchema = z.object({
  intervalMonths: z.number().int().min(1).max(60).optional(),
  nextDueAt: z.string().datetime().or(z.string().date()).optional(),
  isActive: z.boolean().optional(),
});

function addMonths(base: Date, months: number): Date {
  const next = new Date(base);
  next.setUTCMonth(next.getUTCMonth() + months);
  return next;
}

@Injectable()
export class MaintenanceService {
  constructor(
    private readonly prisma: LitanPrismaService,
    private readonly audit: AuditService,
    private readonly referentiel: ReferentielService,
  ) {}

  async listInterventions(status?: string, equipmentId?: string) {
    const items = await this.prisma.intervention.findMany({
      where: {
        ...(status === 'OPEN' || status === 'CLOSED' ? { status } : {}),
        ...(equipmentId ? { equipmentId } : {}),
      },
      include: {
        equipment: { select: { id: true, reference: true, designation: true, status: true } },
      },
      orderBy: [{ status: 'asc' }, { date: 'desc' }],
      take: 200,
    });
    const personIds = items.map((i) => i.reportedByPersonId).filter((v): v is string => Boolean(v));
    const persons = await this.referentiel.resolvePersons(personIds);
    return items.map((i) => ({
      ...i,
      cost: i.cost ? Number(i.cost) : null,
      reportedBy: i.reportedByPersonId ? (persons.get(i.reportedByPersonId) ?? null) : null,
    }));
  }

  async reportFailure(input: unknown, actorPersonId: string) {
    const data = parseOrThrow(reportFailureSchema, input);
    const eq = await this.prisma.equipment.findUnique({ where: { id: data.equipmentId } });
    if (!eq || eq.isArchived) throw notFound('Equipment', data.equipmentId);

    return this.prisma.$transaction(async (tx) => {
      const intervention = await tx.intervention.create({
        data: {
          equipmentId: eq.id,
          type: 'CORRECTIVE',
          status: 'OPEN',
          description: data.description,
          photoUrl: data.photoUrl ?? null,
          reportedByPersonId: actorPersonId,
        },
        include: {
          equipment: { select: { id: true, reference: true, designation: true } },
        },
      });

      await tx.equipment.update({
        where: { id: eq.id },
        data: { status: 'BROKEN' },
      });

      await this.audit.log(
        {
          actorPersonId,
          action: 'FAILURE_REPORT',
          entityType: 'Intervention',
          entityId: intervention.id,
          payload: { equipmentId: eq.id, description: data.description },
        },
        tx,
      );

      return intervention;
    });
  }

  async recordIntervention(input: unknown, actorPersonId: string) {
    const data = parseOrThrow(recordInterventionSchema, input);
    const eq = await this.prisma.equipment.findUnique({ where: { id: data.equipmentId } });
    if (!eq || eq.isArchived) throw notFound('Equipment', data.equipmentId);

    const now = data.date ? new Date(data.date) : new Date();
    const isClosed = Boolean(data.closeImmediately);

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.intervention.create({
        data: {
          equipmentId: eq.id,
          type: data.type,
          status: isClosed ? 'CLOSED' : 'OPEN',
          date: now,
          technician: data.technician ?? null,
          cost: data.cost ?? null,
          result: data.result ?? null,
          description: data.description ?? null,
          reportedByPersonId: actorPersonId,
          closedAt: isClosed ? now : null,
        },
      });

      if (!isClosed) {
        await tx.equipment.update({
          where: { id: eq.id },
          data: { status: data.type === 'PREVENTIVE' ? 'MAINTENANCE' : 'BROKEN' },
        });
      } else if (data.type === 'PREVENTIVE') {
        await this.advancePreventivePlans(tx, eq.id, now);
      }

      await this.audit.log(
        {
          actorPersonId,
          action: 'INTERVENTION_RECORD',
          entityType: 'Intervention',
          entityId: created.id,
          payload: { equipmentId: eq.id, type: data.type, status: created.status },
        },
        tx,
      );

      return { ...created, cost: created.cost ? Number(created.cost) : null };
    });
  }

  async closeIntervention(id: string, input: unknown, actorPersonId: string) {
    const data = parseOrThrow(closeInterventionSchema, input);
    const existing = await this.prisma.intervention.findUnique({ where: { id } });
    if (!existing) throw notFound('Intervention', id);
    if (existing.status === 'CLOSED') {
      throw litanException(
        409,
        'INTERVENTION_ALREADY_CLOSED',
        'Cette intervention est déjà clôturée.',
      );
    }

    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const closed = await tx.intervention.update({
        where: { id },
        data: {
          status: 'CLOSED',
          technician: data.technician ?? existing.technician,
          cost: data.cost !== undefined ? data.cost : existing.cost,
          result: data.result,
          closedAt: now,
        },
      });

      const otherOpen = await tx.intervention.count({
        where: { equipmentId: existing.equipmentId, status: 'OPEN', id: { not: id } },
      });
      if (otherOpen === 0) {
        await tx.equipment.update({
          where: { id: existing.equipmentId },
          data: { status: 'AVAILABLE' },
        });
      }

      if (existing.type === 'PREVENTIVE') {
        await this.advancePreventivePlans(tx, existing.equipmentId, now);
      }

      await this.audit.log(
        {
          actorPersonId,
          action: 'INTERVENTION_CLOSE',
          entityType: 'Intervention',
          entityId: id,
          payload: { equipmentId: existing.equipmentId, result: data.result },
        },
        tx,
      );

      return { ...closed, cost: closed.cost ? Number(closed.cost) : null };
    });
  }

  private async advancePreventivePlans(
    tx: Parameters<Parameters<LitanPrismaService['$transaction']>[0]>[0],
    equipmentId: string,
    doneAt: Date,
  ) {
    const plans = await tx.maintenancePlan.findMany({
      where: { equipmentId, isActive: true },
    });
    for (const plan of plans) {
      await tx.maintenancePlan.update({
        where: { id: plan.id },
        data: {
          lastDoneAt: doneAt,
          nextDueAt: addMonths(doneAt, plan.intervalMonths),
        },
      });
    }
  }

  // ---------- Plans de maintenance préventive ----------

  async listPlans() {
    const now = new Date();
    const plans = await this.prisma.maintenancePlan.findMany({
      include: {
        equipment: { select: { id: true, reference: true, designation: true, status: true } },
      },
      orderBy: [{ isActive: 'desc' }, { nextDueAt: 'asc' }],
    });
    return plans.map((p) => ({
      ...p,
      isDue: p.isActive && p.nextDueAt <= now,
    }));
  }

  async createPlan(input: unknown, actorPersonId: string) {
    const data = parseOrThrow(createPlanSchema, input);
    const eq = await this.prisma.equipment.findUnique({ where: { id: data.equipmentId } });
    if (!eq || eq.isArchived) throw notFound('Equipment', data.equipmentId);

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.maintenancePlan.create({
        data: {
          equipmentId: eq.id,
          intervalMonths: data.intervalMonths,
          nextDueAt: new Date(data.nextDueAt),
          isActive: true,
        },
        include: {
          equipment: { select: { id: true, reference: true, designation: true } },
        },
      });
      await this.audit.log(
        {
          actorPersonId,
          action: 'MAINTENANCE_PLAN_CREATE',
          entityType: 'MaintenancePlan',
          entityId: created.id,
          payload: { equipmentId: eq.id, intervalMonths: data.intervalMonths },
        },
        tx,
      );
      return created;
    });
  }

  async updatePlan(id: string, input: unknown, actorPersonId: string) {
    const data = parseOrThrow(updatePlanSchema, input);
    const existing = await this.prisma.maintenancePlan.findUnique({ where: { id } });
    if (!existing) throw notFound('MaintenancePlan', id);

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.maintenancePlan.update({
        where: { id },
        data: {
          intervalMonths: data.intervalMonths,
          nextDueAt: data.nextDueAt ? new Date(data.nextDueAt) : undefined,
          isActive: data.isActive,
        },
      });
      await this.audit.log(
        {
          actorPersonId,
          action: 'MAINTENANCE_PLAN_UPDATE',
          entityType: 'MaintenancePlan',
          entityId: id,
          payload: data,
        },
        tx,
      );
      return updated;
    });
  }

  async deletePlan(id: string, actorPersonId: string) {
    const existing = await this.prisma.maintenancePlan.findUnique({ where: { id } });
    if (!existing) throw notFound('MaintenancePlan', id);
    await this.prisma.$transaction(async (tx) => {
      await tx.maintenancePlan.delete({ where: { id } });
      await this.audit.log(
        {
          actorPersonId,
          action: 'MAINTENANCE_PLAN_DELETE',
          entityType: 'MaintenancePlan',
          entityId: id,
        },
        tx,
      );
    });
    return { deleted: true, id };
  }
}
