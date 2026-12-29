import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { LitanPrismaService } from '../database/litan-prisma.service.js';

export type PrismaTx = Prisma.TransactionClient;

export interface AuditEntryInput {
  actorPersonId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  payload?: Prisma.InputJsonValue;
  ip?: string | null;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: LitanPrismaService) {}

  async log(entry: AuditEntryInput, tx?: PrismaTx): Promise<void> {
    const db = tx ?? this.prisma;
    await db.auditLog.create({
      data: {
        actorPersonId: entry.actorPersonId ?? null,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId ?? null,
        payload: entry.payload,
        ip: entry.ip ?? null,
      },
    });
  }
}
