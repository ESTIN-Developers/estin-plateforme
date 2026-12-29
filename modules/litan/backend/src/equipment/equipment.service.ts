import { Injectable } from '@nestjs/common';
import QRCode from 'qrcode';
import { z } from 'zod';
import type { EquipmentStatus, Prisma } from '../generated/prisma/client.js';
import { LitanPrismaService } from '../database/litan-prisma.service.js';
import { AuditService } from '../common/audit.service.js';
import {
  handlePrismaError,
  litanException,
  notFound,
  parseOrThrow,
  parsePagination,
} from '../common/errors.js';
import { ReferentielService } from '../referentiel/referentiel.service.js';

const equipmentStatusEnum = z.enum([
  'AVAILABLE',
  'LOANED',
  'ASSIGNED',
  'MAINTENANCE',
  'BROKEN',
  'ARCHIVED',
]);

const createEquipmentSchema = z.object({
  reference: z.string().trim().min(1, 'La référence est obligatoire.').max(64),
  designation: z.string().trim().min(1, 'La désignation est obligatoire.').max(200),
  categoryId: z.string().trim().min(1, 'La catégorie est obligatoire.'),
  supplierId: z.string().trim().nullable().optional(),
  locationId: z.string().trim().nullable().optional(),
  acquisitionDate: z.string().datetime().or(z.string().date()).nullable().optional(),
  status: equipmentStatusEnum.optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
});

const updateEquipmentSchema = createEquipmentSchema.partial();

const assignEquipmentSchema = z.object({
  personId: z.string().trim().max(40).nullable().optional(),
  teamId: z.string().trim().nullable().optional(),
  note: z.string().trim().max(500).optional(),
});

export interface EquipmentListQuery {
  q?: string;
  categoryId?: string;
  status?: string;
  locationId?: string;
  availableOnly?: string;
  includeArchived?: string;
  page?: string;
  pageSize?: string;
}

@Injectable()
export class EquipmentService {
  constructor(
    private readonly prisma: LitanPrismaService,
    private readonly audit: AuditService,
    private readonly referentiel: ReferentielService,
  ) {}

  buildWhere(query: EquipmentListQuery): Prisma.EquipmentWhereInput {
    const where: Prisma.EquipmentWhereInput = {};
    if (query.includeArchived !== 'true') {
      where.isArchived = false;
    }
    if (query.q?.trim()) {
      const q = query.q.trim();
      where.OR = [
        { reference: { contains: q, mode: 'insensitive' } },
        { designation: { contains: q, mode: 'insensitive' } },
      ];
    }
    if (query.categoryId) where.categoryId = query.categoryId;
    if (query.locationId) where.locationId = query.locationId;
    if (query.availableOnly === 'true') {
      where.status = 'AVAILABLE';
      where.isArchived = false;
    } else if (query.status && equipmentStatusEnum.safeParse(query.status).success) {
      where.status = query.status as EquipmentStatus;
    }
    return where;
  }

  async list(query: EquipmentListQuery) {
    const where = this.buildWhere(query);
    const { page, pageSize, skip, take } = parsePagination(query);

    const [items, total] = await Promise.all([
      this.prisma.equipment.findMany({
        where,
        include: {
          category: { select: { id: true, name: true } },
          location: { select: { id: true, name: true, roomId: true } },
          supplier: { select: { id: true, name: true } },
          assignedTeam: { select: { id: true, name: true } },
        },
        orderBy: [{ designation: 'asc' }, { reference: 'asc' }],
        skip,
        take,
      }),
      this.prisma.equipment.count({ where }),
    ]);

    const personIds = items.map((e) => e.currentPersonId).filter((id): id is string => Boolean(id));
    const persons = await this.referentiel.resolvePersons(personIds);

    return {
      items: items.map((item) => ({
        ...item,
        currentPerson: item.currentPersonId ? (persons.get(item.currentPersonId) ?? null) : null,
      })),
      total,
      page,
      pageSize,
    };
  }

  async getById(id: string) {
    const item = await this.prisma.equipment.findUnique({
      where: { id },
      include: {
        category: true,
        location: true,
        supplier: true,
        assignedTeam: true,
        maintenancePlans: { orderBy: { nextDueAt: 'asc' } },
      },
    });
    if (!item) throw notFound('Equipment', id);
    const persons = item.currentPersonId
      ? await this.referentiel.resolvePersons([item.currentPersonId])
      : new Map();
    return {
      ...item,
      currentPerson: item.currentPersonId ? (persons.get(item.currentPersonId) ?? null) : null,
    };
  }

  async create(input: unknown, actorPersonId: string) {
    const data = parseOrThrow(createEquipmentSchema, input);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const created = await tx.equipment.create({
          data: {
            reference: data.reference,
            designation: data.designation,
            categoryId: data.categoryId,
            supplierId: data.supplierId || null,
            locationId: data.locationId || null,
            acquisitionDate: data.acquisitionDate ? new Date(data.acquisitionDate) : null,
            status: data.status ?? 'AVAILABLE',
            notes: data.notes ?? null,
          },
          include: { category: true, location: true, supplier: true },
        });
        await this.audit.log(
          {
            actorPersonId,
            action: 'EQUIPMENT_CREATE',
            entityType: 'Equipment',
            entityId: created.id,
            payload: { reference: created.reference, designation: created.designation },
          },
          tx,
        );
        return created;
      });
    } catch (err) {
      handlePrismaError(err, 'Un matériel portant cette référence existe déjà.');
    }
  }

  async update(id: string, input: unknown, actorPersonId: string) {
    const data = parseOrThrow(updateEquipmentSchema, input);
    const existing = await this.prisma.equipment.findUnique({ where: { id } });
    if (!existing) throw notFound('Equipment', id);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const updated = await tx.equipment.update({
          where: { id },
          data: {
            ...data,
            acquisitionDate:
              data.acquisitionDate === undefined
                ? undefined
                : data.acquisitionDate
                  ? new Date(data.acquisitionDate)
                  : null,
          },
          include: { category: true, location: true, supplier: true, assignedTeam: true },
        });
        await this.audit.log(
          {
            actorPersonId,
            action: 'EQUIPMENT_UPDATE',
            entityType: 'Equipment',
            entityId: id,
            payload: data,
          },
          tx,
        );
        return updated;
      });
    } catch (err) {
      handlePrismaError(err, 'Un matériel portant cette référence existe déjà.');
    }
  }

  async archive(id: string, actorPersonId: string) {
    const existing = await this.prisma.equipment.findUnique({ where: { id } });
    if (!existing) throw notFound('Equipment', id);
    if (existing.status === 'LOANED') {
      throw litanException(
        409,
        'EQUIPMENT_LOANED',
        "Impossible d'archiver un matériel actuellement emprunté.",
      );
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.equipment.update({
        where: { id },
        data: { isArchived: true, status: 'ARCHIVED' },
      });
      await this.audit.log(
        { actorPersonId, action: 'EQUIPMENT_ARCHIVE', entityType: 'Equipment', entityId: id },
        tx,
      );
      return updated;
    });
  }

  async restore(id: string, actorPersonId: string) {
    const existing = await this.prisma.equipment.findUnique({ where: { id } });
    if (!existing) throw notFound('Equipment', id);
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.equipment.update({
        where: { id },
        data: { isArchived: false, status: 'AVAILABLE' },
      });
      await this.audit.log(
        { actorPersonId, action: 'EQUIPMENT_RESTORE', entityType: 'Equipment', entityId: id },
        tx,
      );
      return updated;
    });
  }

  async assign(id: string, input: unknown, actorPersonId: string) {
    const data = parseOrThrow(assignEquipmentSchema, input);
    const existing = await this.prisma.equipment.findUnique({ where: { id } });
    if (!existing) throw notFound('Equipment', id);
    if (existing.isArchived) {
      throw litanException(422, 'EQUIPMENT_ARCHIVED', "Impossible d'affecter un matériel archivé.");
    }
    if (existing.status === 'LOANED') {
      throw litanException(
        409,
        'EQUIPMENT_LOANED',
        "Impossible d'affecter un matériel actuellement emprunté.",
      );
    }

    const personId = data.personId || null;
    const teamId = data.teamId || null;
    if (personId && teamId) {
      throw litanException(
        422,
        'AMBIGUOUS_ASSIGNMENT',
        'Affecter soit à une personne, soit à une équipe (pas les deux).',
      );
    }

    const isUnassign = !personId && !teamId;
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.equipment.update({
        where: { id },
        data: {
          currentPersonId: personId,
          assignedTeamId: teamId,
          status: isUnassign ? 'AVAILABLE' : 'ASSIGNED',
        },
        include: { assignedTeam: true },
      });
      await this.audit.log(
        {
          actorPersonId,
          action: isUnassign ? 'EQUIPMENT_UNASSIGN' : 'EQUIPMENT_ASSIGN',
          entityType: 'Equipment',
          entityId: id,
          payload: { personId, teamId, note: data.note ?? null },
        },
        tx,
      );
      return updated;
    });
  }

  async history(id: string) {
    const existing = await this.prisma.equipment.findUnique({ where: { id } });
    if (!existing) throw notFound('Equipment', id);

    const [logs, loans, interventions] = await Promise.all([
      this.prisma.auditLog.findMany({
        where: { entityType: 'Equipment', entityId: id },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      this.prisma.loan.findMany({
        where: { equipmentId: id },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      this.prisma.intervention.findMany({
        where: { equipmentId: id },
        orderBy: { date: 'desc' },
        take: 50,
      }),
    ]);

    const personIds = [
      ...logs.map((l) => l.actorPersonId),
      ...loans.map((l) => l.requesterPersonId),
      ...loans.map((l) => l.validatedByPersonId),
      ...interventions.map((i) => i.reportedByPersonId),
    ].filter((v): v is string => Boolean(v));
    const persons = await this.referentiel.resolvePersons(personIds);

    const entries = [
      ...logs.map((l) => ({
        id: `audit-${l.id}`,
        kind: 'AUDIT' as const,
        date: l.createdAt.toISOString(),
        action: l.action,
        actor: l.actorPersonId ? (persons.get(l.actorPersonId) ?? null) : null,
        detail: l.payload,
      })),
      ...loans.map((l) => ({
        id: `loan-${l.id}`,
        kind: 'LOAN' as const,
        date: l.createdAt.toISOString(),
        action: `LOAN_${l.status}`,
        actor: persons.get(l.requesterPersonId) ?? null,
        detail: {
          startDate: l.startDate,
          endDate: l.endDate,
          status: l.status,
          returnCondition: l.returnCondition,
        },
      })),
      ...interventions.map((i) => ({
        id: `int-${i.id}`,
        kind: 'INTERVENTION' as const,
        date: i.date.toISOString(),
        action: `INTERVENTION_${i.type}_${i.status}`,
        actor: i.reportedByPersonId ? (persons.get(i.reportedByPersonId) ?? null) : null,
        detail: {
          type: i.type,
          status: i.status,
          technician: i.technician,
          description: i.description,
          result: i.result,
        },
      })),
    ].sort((a, b) => b.date.localeCompare(a.date));

    return {
      equipment: {
        id: existing.id,
        reference: existing.reference,
        designation: existing.designation,
      },
      entries,
    };
  }

  async qrCode(id: string, baseUrl: string) {
    const item = await this.prisma.equipment.findUnique({ where: { id } });
    if (!item) throw notFound('Equipment', id);
    const targetUrl = `${baseUrl.replace(/\/+$/, '')}/litan/materiel/${item.id}`;
    const svg = await QRCode.toString(targetUrl, { type: 'svg', margin: 1, width: 220 });
    return {
      equipmentId: item.id,
      reference: item.reference,
      designation: item.designation,
      url: targetUrl,
      svg,
    };
  }
}
