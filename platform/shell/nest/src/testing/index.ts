import type { INestApplication, Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ShellAuthModule } from '../auth/shell-auth.module.js';
import { configureApp } from '../configure-app.js';

/**
 * Démarre en mémoire une application configurée comme l'application hôte
 * (préfixe /api/v1, guard global, format d'erreur), avec les modules donnés.
 * À utiliser avec Supertest : `request(app.getHttpServer()).get('/api/v1/mon-module')`.
 */
export async function createModuleTestApp(...modules: Type<unknown>[]): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({
    imports: [ShellAuthModule, ...modules],
  }).compile();
  const app = moduleRef.createNestApplication({ logger: false });
  configureApp(app);
  await app.init();
  return app;
}
