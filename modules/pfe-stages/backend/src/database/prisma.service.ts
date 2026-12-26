import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, type Prisma } from '../generated/prisma/client.js';
import { databaseUrl } from './database-url.js';

/** Client d'une transaction en cours. */
export type Tx = Prisma.TransactionClient;

/**
 * Client Prisma limité au schéma `pfe_stages`. La connexion s'ouvre à la première requête. Sessions
 * en UTC : l'adaptateur `pg` échange les instants sans décalage horaire, un serveur réglé sur un
 * autre fuseau les décalerait.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor() {
    super({
      adapter: new PrismaPg(
        { connectionString: databaseUrl(), options: '-c TimeZone=UTC' },
        { schema: 'pfe_stages' },
      ),
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
