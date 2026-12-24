import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import type { Prisma } from './generated/prisma/client.js';
import { PrismaClient } from './generated/prisma/client.js';
import type { AccountAuditEvent } from './audit.js';
import {
  IDENTITY_AUDIT_DATABASE_URL,
  type AuditEventPage,
  type AuditEventStore,
  type ListAuditEventsQuery,
  type StoredAuditEvent,
} from './audit-store.js';

/**
 * Magasin du journal d'audit sur PostgreSQL (A1-06, schéma `identity_audit`).
 * Sert à la fois de `AccountAuditSink` (écriture) et de magasin de consultation.
 *
 * Prisma 7 n'embarque plus de moteur de requête : la connexion passe par un adaptateur (`pg`)
 * et elle est paresseuse — le constructeur ne contacte pas la base, pour que l'application
 * démarre et que le journal applicatif par défaut reste utilisable sans base configurée.
 */
@Injectable()
export class PrismaAuditStore extends PrismaClient implements AuditEventStore, OnModuleDestroy {
  private readonly logger = new Logger(PrismaAuditStore.name);

  constructor(@Inject(IDENTITY_AUDIT_DATABASE_URL) databaseUrl: string) {
    super({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
    this.logger.log('Journal d’audit Prisma configuré (connexion à la première requête).');
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }

  async record(event: AccountAuditEvent): Promise<void> {
    await this.auditEvent.create({
      data: {
        action: event.action,
        actor: event.actor,
        target: event.target,
        changes: event.changes as Prisma.InputJsonValue,
        requestId: event.requestId ?? null,
        occurredAt: new Date(event.at),
      },
    });
  }

  async list(query: ListAuditEventsQuery): Promise<AuditEventPage> {
    const where: Prisma.AuditEventWhereInput = {
      ...(query.actor ? { actor: query.actor } : {}),
      ...(query.target ? { target: query.target } : {}),
      ...(query.action ? { action: query.action } : {}),
      ...(query.from || query.to
        ? {
            occurredAt: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
    };
    const offset = (query.page - 1) * query.pageSize;
    const [rows, total] = await Promise.all([
      this.auditEvent.findMany({
        where,
        orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
        skip: offset,
        take: query.pageSize,
      }),
      this.auditEvent.count({ where }),
    ]);
    return {
      items: rows.map((row): StoredAuditEvent => ({
        id: row.id,
        action: row.action as StoredAuditEvent['action'],
        actor: row.actor,
        target: row.target,
        changes: row.changes as StoredAuditEvent['changes'],
        occurredAt: row.occurredAt.toISOString(),
        ...(row.requestId ? { requestId: row.requestId } : {}),
      })),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }
}
