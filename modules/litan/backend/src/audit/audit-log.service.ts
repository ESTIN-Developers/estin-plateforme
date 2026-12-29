import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { LitanPrismaService } from '../database/litan-prisma.service.js';
import { parsePagination } from '../common/errors.js';
import { ReferentielService } from '../referentiel/referentiel.service.js';

export interface AuditListQuery {
  actorPersonId?: string;
  action?: string;
  entityType?: string;
  from?: string;
  to?: string;
  page?: string;
  pageSize?: string;
}

@Injectable()
export class AuditLogReadService {
  constructor(
    private readonly prisma: LitanPrismaService,
    private readonly referentiel: ReferentielService,
  ) {}

  async list(query: AuditListQuery) {
    const where: Prisma.AuditLogWhereInput = {};
    if (query.actorPersonId?.trim()) where.actorPersonId = query.actorPersonId.trim();
    if (query.action?.trim()) where.action = { contains: query.action.trim(), mode: 'insensitive' };
    if (query.entityType?.trim()) where.entityType = query.entityType.trim();
    if (query.from || query.to) {
      where.createdAt = {
        ...(query.from ? { gte: new Date(query.from) } : {}),
        ...(query.to ? { lte: new Date(query.to) } : {}),
      };
    }

    const { page, pageSize, skip, take } = parsePagination(query);
    const [items, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    const personIds = items.map((l) => l.actorPersonId).filter((v): v is string => Boolean(v));
    const persons = await this.referentiel.resolvePersons(personIds);

    return {
      items: items.map((l) => ({
        ...l,
        actor: l.actorPersonId ? (persons.get(l.actorPersonId) ?? null) : null,
      })),
      total,
      page,
      pageSize,
    };
  }
}
