import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPfeTestApp } from '../testing/create-pfe-test-app.js';
import { DashboardService } from './dashboard.service.js';

/**
 * Accès aux routes des tableaux de bord (tag `dashboard` du contrat), sans base : le service est
 * remplacé par un bouchon. Pour chaque route : sans jeton → 401, rôle absent de `x-roles` → 403,
 * rôle autorisé → statut du contrat. Aucune de ces routes n'a de paramètre à valider.
 */

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const service = {
  get: vi.fn(async () => ({ kind: 'student', applications: [], assignment: null })),
  counters: vi.fn(async () => ({ notifications: 2 })),
  export: vi.fn(async () => ({
    fileName: 'indicateurs_pfe.xlsx',
    contentType: XLSX_TYPE,
    content: Buffer.from('PK classeur'),
  })),
};

const ACCOUNTS = {
  student: 'etu-0083',
  teacher: 'ens-0010',
  departmentHead: 'ens-0009',
  administration: 'adm-0001',
  noRole: 'tst-0001',
} as const;

const ALL = [ACCOUNTS.student, ACCOUNTS.teacher, ACCOUNTS.departmentHead, ACCOUNTS.administration];
const API = '/api/v1/pfe';

describe('API /api/v1/pfe/dashboard (accès)', () => {
  let app: INestApplication;
  let tokenFor: (personId: string, claims?: Record<string, unknown>) => string;

  beforeAll(async () => {
    ({ app, tokenFor } = await createPfeTestApp({
      overrides: [{ provide: DashboardService, useValue: service }],
    }));
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  const call = (path: string, personId?: string) => {
    const req = request(app.getHttpServer()).get(`${API}${path}`);
    return personId ? req.set('Authorization', `Bearer ${tokenFor(personId)}`) : req;
  };
  const without = (...ids: string[]) => [...ALL, ACCOUNTS.noRole].filter((id) => !ids.includes(id));

  const routes: { name: string; path: string; allowed: string[]; status: number }[] = [
    { name: 'GET /dashboard (getDashboard)', path: '/dashboard', allowed: ALL, status: 200 },
    {
      name: 'GET /dashboard/counters (getDashboardCounters)',
      path: '/dashboard/counters',
      allowed: ALL,
      status: 200,
    },
    {
      name: 'GET /dashboard/export (exportDashboard)',
      path: '/dashboard/export',
      allowed: [ACCOUNTS.administration],
      status: 200,
    },
  ];

  describe.each(routes)('$name', ({ path, allowed, status }) => {
    it('sans jeton → 401 AUTH_TOKEN_MISSING', async () => {
      const res = await call(path);
      expect(res.status).toBe(401);
      expect(res.body.code).toBe('AUTH_TOKEN_MISSING');
    });

    it.each(without(...allowed))(
      '%s (rôle absent de x-roles) → 403 AUTH_FORBIDDEN',
      async (personId) => {
        const res = await call(path, personId);
        expect(res.status).toBe(403);
        expect(res.body.code).toBe('AUTH_FORBIDDEN');
      },
    );

    it.each(allowed)(`%s → ${status}`, async (personId) => {
      const res = await call(path, personId);
      expect(res.status).toBe(status);
    });
  });

  describe('acteur transmis au service', () => {
    const actor = (personId: string, roles: string[]) =>
      expect.objectContaining({ personId, roles: expect.arrayContaining(roles) });

    it.each([
      [ACCOUNTS.student, ['student']],
      [ACCOUNTS.teacher, ['teacher']],
      [ACCOUNTS.departmentHead, ['teacher', 'department-head']],
      [ACCOUNTS.administration, ['administration']],
    ])('GET /dashboard : %s, rôles %j', async (personId, roles) => {
      const res = await call('/dashboard', personId).expect(200);
      expect(res.body).toEqual({ kind: 'student', applications: [], assignment: null });
      expect(service.get).toHaveBeenCalledWith(actor(personId, roles));
    });

    it('GET /dashboard : une personne à plusieurs rôles arrive au service avec tous ses rôles (R16)', async () => {
      const token = tokenFor(ACCOUNTS.teacher, { roles: ['teacher', 'administration'] });
      await request(app.getHttpServer())
        .get(`${API}/dashboard`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(service.get).toHaveBeenCalledWith(
        actor(ACCOUNTS.teacher, ['teacher', 'administration']),
      );
    });

    it("GET /dashboard/counters : les compteurs de l'acteur", async () => {
      const res = await call('/dashboard/counters', ACCOUNTS.teacher).expect(200);
      expect(res.body).toEqual({ notifications: 2 });
      expect(service.counters).toHaveBeenCalledWith(actor(ACCOUNTS.teacher, ['teacher']));
    });

    it('GET /dashboard/export : le classeur, son type et son nom', async () => {
      const res = await call('/dashboard/export', ACCOUNTS.administration)
        .responseType('blob')
        .expect(200);
      expect(res.headers['content-type']).toBe(XLSX_TYPE);
      expect(res.headers['content-disposition']).toBe(
        'attachment; filename="indicateurs_pfe.xlsx"',
      );
      expect((res.body as Buffer).toString()).toBe('PK classeur');
      expect(service.export).toHaveBeenCalledWith();
    });
  });
});
