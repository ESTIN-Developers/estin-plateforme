import { Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import { litanDatabaseUrl } from './database-url.js';

export const LITAN_SESSION_OPTIONS = '-c TimeZone=UTC';

/**
 * Client Prisma du module LITAN, isolé sur le schéma PostgreSQL `litan`, sessions en UTC.
 */
@Injectable()
export class LitanPrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor() {
    super({
      adapter: new PrismaPg(
        { connectionString: litanDatabaseUrl(), options: LITAN_SESSION_OPTIONS },
        { schema: 'litan' },
      ),
    });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
