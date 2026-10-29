import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { configureApp } from '@estin/shell-nest';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from './app.module.js';

/** L'application hôte complète, telle que démarrée par main.ts. */
describe('application hôte', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/v1/shell/health répond', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/shell/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('sert le module Hello sous /api/v1/hello', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/hello');
    expect(res.status).toBe(200);
    expect(res.body.module).toBe('hello');
  });

  it('renvoie ROUTE_NOT_FOUND pour une route inconnue', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/inexistant');
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('ROUTE_NOT_FOUND');
  });

  it('ne sert rien hors du préfixe /api/v1', async () => {
    const res = await request(app.getHttpServer()).get('/hello');
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('ROUTE_NOT_FOUND');
  });
});
