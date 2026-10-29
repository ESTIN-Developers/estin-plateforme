import type { INestApplication } from '@nestjs/common';
import { createModuleTestApp } from '@estin/shell-nest/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { HelloModule } from './hello.module.js';

/** Test d'intégration : le module tourne dans une application configurée comme l'hôte. */
describe('API /api/v1/hello', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createModuleTestApp(HelloModule);
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /health répond sans jeton', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/hello/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('GET / répond sans jeton (route publique de démonstration)', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/hello');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      module: 'hello',
      label: 'Hello module',
      message: 'Bonjour depuis Hello module !',
    });
  });

  it('GET /greetings/:name est fermé sans jeton (format d’erreur commun)', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/hello/greetings/Amina');
    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ code: 'AUTH_TOKEN_MISSING' });
    expect(typeof res.body.message).toBe('string');
  });
});
