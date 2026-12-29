import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, type Prisma } from '../generated/prisma/client.js';
import { databaseUrl } from './database-url.js';

/** Client d'une transaction Prisma en cours. */
export type Tx = Prisma.TransactionClient;

/**
 * Client Prisma borné au schéma `pfe_iris`. Sessions fixées en UTC pour éviter tout décalage
 * horaire avec l'adaptateur `pg`.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor() {
    super({
      adapter: new PrismaPg(
        { connectionString: databaseUrl(), options: '-c TimeZone=UTC' },
        { schema: 'pfe_iris' },
      ),
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
