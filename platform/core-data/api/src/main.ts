import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { configureApp } from '@estin/shell-nest';
import { CORE_DATA_API_PREFIX } from '@estin/core-data-contracts';
import { AppModule } from './app.module.js';
import { APP_CONFIG } from './config/config.module.js';
import type { AppConfig } from './config/env.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.forRoot());
  // Préfixe commun de la plateforme (`api/v1`), X-Request-Id et filtre d'erreurs `{ code, message, detail }`.
  configureApp(app);
  // Import CSV (Lot 2) : corps texte brut, limite 5 Mo.
  app.useBodyParser('text', { type: ['text/csv', 'text/plain'], limit: '5mb' });
  // Dépôt de fichiers en base64 (5 Mo décodés ≈ 6,7 Mo encodés) : on relève la limite JSON.
  app.useBodyParser('json', { limit: '8mb' });
  // Le service expose ses routes sous `/api/v1/core-data`.
  app.setGlobalPrefix(CORE_DATA_API_PREFIX.replace(/^\//, ''));
  app.enableShutdownHooks();

  const config = app.get<AppConfig>(APP_CONFIG);
  await app.listen(config.port);
  Logger.log(
    `Service du référentiel prêt sur http://localhost:${config.port}${CORE_DATA_API_PREFIX}`,
    'Bootstrap',
  );
}

void bootstrap();
