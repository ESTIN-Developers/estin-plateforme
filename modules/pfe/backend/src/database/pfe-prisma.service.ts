import { Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import { pfeDatabaseUrl } from './database-url.js';

/**
 * Fuseau des sessions PostgreSQL du module. L'adaptateur `pg` de Prisma envoie les instants sans
 * décalage horaire et relit ceux de la base sans tenir compte du leur : sur un serveur réglé sur un
 * autre fuseau qu'UTC (PostgreSQL installé sur un poste en Algérie, par exemple), chaque instant
 * enregistré serait décalé d'autant, et les comparaisons avec l'heure de la base faussées.
 */
export const PFE_SESSION_OPTIONS = '-c TimeZone=UTC';

/**
 * Client Prisma du module, limité au schéma PostgreSQL `pfe`, sessions en UTC.
 * Base : PFE_DATABASE_URL, sinon le PostgreSQL du Docker Compose de P3 (voir database-url.ts).
 */
@Injectable()
export class PfePrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor() {
    super({
      adapter: new PrismaPg(
        { connectionString: pfeDatabaseUrl(), options: PFE_SESSION_OPTIONS },
        { schema: 'pfe' },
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
