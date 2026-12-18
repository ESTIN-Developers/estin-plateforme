import { Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import { pfeDatabaseUrl } from './database-url.js';

/**
 * Client Prisma du module, limité au schéma PostgreSQL `pfe`.
 * Base : PFE_DATABASE_URL, sinon le PostgreSQL du Docker Compose de P3 (voir database-url.ts).
 */
@Injectable()
export class PfePrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor() {
    super({ adapter: new PrismaPg({ connectionString: pfeDatabaseUrl() }, { schema: 'pfe' }) });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
