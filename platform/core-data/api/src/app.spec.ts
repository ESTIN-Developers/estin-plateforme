import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { configureApp } from '@estin/shell-nest';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from './app.module.js';
import { SERVICE_VERSION } from './version.js';

/**
 * Tests de fumée du squelette (P2-S2-01) : démarrage, santé, format d'erreur commun.
 * Aucun accès à PostgreSQL n'est nécessaire : le client Prisma est paresseux.
 */
describe('@estin/core-data-api — squelette', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot()] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    app.setGlobalPrefix('api/v1/core-data');
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/v1/core-data/health répond 200 sans jeton', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/core-data/health')
      .expect(200);

    expect(response.body).toEqual({ status: 'ok', version: SERVICE_VERSION });
  });

  it('une route inconnue répond au format { code, message, detail }', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/core-data/inconnue')
      .expect(404);

    expect(response.body).toMatchObject({ code: 'ROUTE_NOT_FOUND' });
    expect(typeof response.body.message).toBe('string');
  });

  it('une route hors du préfixe /api/v1 est refusée par la coque', async () => {
    const response = await request(app.getHttpServer()).get('/inconnue').expect(404);

    expect(response.body).toMatchObject({ code: 'ROUTE_NOT_FOUND' });
  });
});
