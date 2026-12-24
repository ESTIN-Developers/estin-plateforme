import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import { APP_CONFIG } from '../config/config.module.js';
import type { AppConfig } from '../config/env.js';

/**
 * Accès à PostgreSQL via Prisma.
 *
 * Prisma 7 n'embarque plus de moteur de requête : la connexion passe par un adaptateur (`pg`).
 * La connexion est **paresseuse** — le constructeur ne contacte pas la base — pour que `/health`
 * et les tests d'erreur puissent tourner sans PostgreSQL.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    super({ adapter: new PrismaPg({ connectionString: config.databaseUrl }) });
    this.logger.log('Client Prisma configuré (connexion à la première requête).');
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
