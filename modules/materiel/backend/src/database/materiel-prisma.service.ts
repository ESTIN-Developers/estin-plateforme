import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, type Prisma } from '../generated/prisma/client.js';
import { materielDatabaseUrl } from './database-url.js';

/** Client Prisma, ou transaction en cours : les fonctions d'écriture acceptent les deux. */
export type Db = Prisma.TransactionClient;

/**
 * Client Prisma du module, limité au schéma PostgreSQL `materiel`. Sessions en UTC : l'adaptateur
 * `pg` échange les instants sans décalage horaire (même précaution que le module PFE).
 * La connexion s'ouvre à la première requête : une base absente n'empêche pas l'API hôte de démarrer.
 */
@Injectable()
export class MaterielPrismaService extends PrismaClient implements OnModuleDestroy {
  constructor() {
    super({
      adapter: new PrismaPg(
        { connectionString: materielDatabaseUrl(), options: '-c TimeZone=UTC' },
        { schema: 'materiel' },
      ),
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
