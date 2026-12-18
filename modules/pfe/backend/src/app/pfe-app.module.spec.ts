import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createTestTokenIssuer } from '@estin/identity-auth/testing';
import { configureApp } from '@estin/shell-nest';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ApplicationsService } from '../applications/applications.service.js';
import { p1DepartmentId } from '../testing/p1-test-accounts.js';
import { PfeAppModule } from './pfe-app.module.js';

/**
 * L'application autonome telle que `main.ts` la démarre (sans écoute réseau) : guard de P1 avec des
 * jetons signés localement, routes de P1, module PFE. Sans base : le seul service appelé est un bouchon.
 */
describe('API PFE autonome (PfeAppModule)', () => {
  const tokens = createTestTokenIssuer();
  const listMine = vi.fn((_actor: unknown) => Promise.resolve({ data: [] }));
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [PfeAppModule.forRoot(tokens.moduleOptions)],
    })
      .overrideProvider(ApplicationsService)
      .useValue({ listMine })
      .compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  const bearer = (personId: 'etu-0083' | 'ens-0009') => `Bearer ${tokens.tokenFor(personId)}`;

  it('sert la sonde de P1 : GET /api/v1/identity/health → 200', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/identity/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('sert la sonde du module : GET /api/v1/pfe/health → 200', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/pfe/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('refuse une route PFE sans jeton : 401 AUTH_TOKEN_MISSING', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/pfe/dashboard');
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('AUTH_TOKEN_MISSING');
  });

  it('mène un étudiant jusqu’au contrôleur PFE d’une route étudiante', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/pfe/applications/mine')
      .set('Authorization', bearer('etu-0083'));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: [] });
    expect(listMine).toHaveBeenCalledExactlyOnceWith({
      personId: 'etu-0083',
      roles: ['student'],
      departmentId: p1DepartmentId('etu-0083'),
    });
  });

  it('refuse à un étudiant une route enseignante : 403 AUTH_FORBIDDEN', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/pfe/applications/received')
      .set('Authorization', bearer('etu-0083'));
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('AUTH_FORBIDDEN');
  });

  it('renvoie le profil du jeton : GET /api/v1/identity/me', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/identity/me')
      .set('Authorization', bearer('ens-0009'));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      personId: 'ens-0009',
      departmentId: p1DepartmentId('ens-0009'),
    });
  });
});
