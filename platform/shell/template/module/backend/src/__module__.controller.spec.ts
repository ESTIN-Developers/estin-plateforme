import type { INestApplication } from '@nestjs/common';
import { createModuleTestApp } from '@estin/shell-nest/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { __Module__Module } from './__module__.module.js';

/** Test d'intégration : le module tourne dans une application configurée comme l'hôte. */
describe('API /api/v1/__module__', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createModuleTestApp(__Module__Module);
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /health répond sans jeton', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/__module__/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('GET / est fermé sans jeton (format d’erreur commun)', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/__module__');
    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ code: 'AUTH_TOKEN_MISSING' });
    expect(typeof res.body.message).toBe('string');
  });

  it('GET /greetings/:name est fermé sans jeton', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/__module__/greetings/Amina');
    expect(res.status).toBe(401);
  });
});
