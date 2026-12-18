import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { configureApp } from '@estin/shell-nest';
import { PfeAppModule } from './app/pfe-app.module.js';

/**
 * Point d'entrée de l'API PFE autonome : `pnpm --filter @estin/pfe-backend start` (après build) ou
 * `dev`. Port : `PFE_API_PORT` (défaut 3333). Non exporté par `index.ts`.
 */
async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(PfeAppModule.forRoot());
  configureApp(app);
  app.enableShutdownHooks();

  const port = Number(process.env['PFE_API_PORT'] || 3333);
  await app.listen(port);
  Logger.log(`API PFE prête sur http://localhost:${port}/api/v1`, 'Bootstrap');
}

void bootstrap();
