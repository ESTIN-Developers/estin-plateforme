import { Injectable } from '@nestjs/common';
import { AUDIT_ACTIONS, AUDIT_ENTITIES } from '../audit/audit.js';
import { assertValid } from '../common/errors.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { parseDay } from '../internships/internship-rules.js';
import { filterErrors, isUuid, oneOf, type Filters } from './filters.js';

export const AUDIT_FILTERS = [
  'entityType',
  'entityId',
  'action',
  'actorId',
  'from',
  'to',
  'limit',
  'cursor',
] as const;
export type AuditQuery = Filters<(typeof AUDIT_FILTERS)[number]>;

export interface AuditEntry {
  id: string;
  actorId: string;
  action: string;
  entityType: string;
  entityId: string;
  details: Record<string, string>;
  createdAt: string;
}

export interface AuditPage {
  items: AuditEntry[];
  /** À renvoyer en `cursor` pour la suite ; `null` à la dernière page. */
  nextCursor: string | null;
}

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;
const INSTANT =
  /^([0-9]{4}-[0-9]{2}-[0-9]{2})T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9](\.[0-9]+)?(Z|[+-]([01][0-9]|2[0-3]):[0-5][0-9])$/;

/** Date et heure avec fuseau ; `Date` seul accepterait le 30 février. */
function isInstant(text: string): boolean {
  const day = INSTANT.exec(text)?.[1];
  return day !== undefined && parseDay(day) !== null;
}

const isLimit = (text: string) =>
  /^[0-9]+$/.test(text) && Number(text) >= 1 && Number(text) <= MAX_LIMIT;

function auditWhere(query: AuditQuery): Prisma.AuditEventWhereInput {
  const { entityType, entityId, action, actorId, from, to, cursor } = query;
  const where: Prisma.AuditEventWhereInput = {
    createdAt: { ...(from ? { gte: new Date(from) } : {}), ...(to ? { lt: new Date(to) } : {}) },
  };
  if (entityType) where.entityType = entityType;
  if (entityId) where.entityId = entityId;
  if (action) where.action = action;
  if (actorId) where.actorId = actorId;
  // L'entrée du curseur a déjà été rendue.
  if (cursor) where.id = { not: cursor };
  return where;
}

/** Lecture du journal d'audit (PFE-31), du plus récent au plus ancien. */
@Injectable()
export class AuditLogService {
  constructor(private readonly prisma: PrismaService) {}

  async page(query: AuditQuery): Promise<AuditPage> {
    assertValid(
      filterErrors(query, {
        entityType: oneOf(AUDIT_ENTITIES),
        entityId: isUuid,
        action: oneOf(AUDIT_ACTIONS),
        actorId: (value) => /^[a-z]{3}-[0-9]{4}$/.test(value),
        from: isInstant,
        to: isInstant,
        limit: isLimit,
        cursor: isUuid,
      }),
    );
    const size = query.limit ? Number(query.limit) : DEFAULT_LIMIT;
    // Le curseur est l'identifiant de la dernière entrée rendue : la base compare les dates à la
    // microseconde, qu'une `Date` perdrait. Une entrée de plus dit s'il reste une page.
    const rows = await this.prisma.auditEvent.findMany({
      where: auditWhere(query),
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: size + 1,
      ...(query.cursor ? { cursor: { id: query.cursor } } : {}),
    });
    const items = rows.slice(0, size).map((row) => ({
      id: row.id,
      actorId: row.actorId,
      action: row.action,
      entityType: row.entityType,
      entityId: row.entityId,
      details: row.details as Record<string, string>,
      createdAt: row.createdAt.toISOString(),
    }));
    return { items, nextCursor: rows.length > size ? (items.at(-1)?.id ?? null) : null };
  }
}
