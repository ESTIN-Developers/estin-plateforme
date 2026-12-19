import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPfeTestApp } from '../testing/create-pfe-test-app.js';
import { ActivityLogService } from './activity-log.service.js';

/**
 * Accès aux routes du journal (tag `activity-log` du contrat), sans base : le service est remplacé
 * par un bouchon. Pour chaque route : sans jeton → 401, rôle absent de `x-roles` → 403, rôle
 * autorisé → statut du contrat ; filtres validés (422 VALIDATION_FAILED sur `query.<nom>`, le
 * service n'est pas appelé).
 */

const ENTRY = {
  id: 12,
  category: 'subject',
  action: 'Sujet validé',
  at: '2026-12-17T08:00:00.000Z',
  person: null,
  target: 'PFE-2027-001',
  detail: null,
};
const PAGE = {
  data: [ENTRY],
  pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 },
};

const service = {
  list: vi.fn(async () => PAGE),
  exportCsv: vi.fn(async () => ({
    fileName: 'journal_pfe.csv',
    contentType: 'text/csv; charset=utf-8',
    content: Buffer.from('\uFEFF"Date"', 'utf8'),
  })),
};

const ACCOUNTS = {
  student: 'etu-0083',
  teacher: 'ens-0010',
  departmentHead: 'ens-0009',
  administration: 'adm-0001',
  noRole: 'tst-0001',
} as const;

const API = '/api/v1/pfe/activity-log';

describe('API /api/v1/pfe/activity-log (accès)', () => {
  let app: INestApplication;
  let tokenFor: (personId: string) => string;

  beforeAll(async () => {
    ({ app, tokenFor } = await createPfeTestApp({
      overrides: [{ provide: ActivityLogService, useValue: service }],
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

  const routes: { name: string; path: string; allowed: string[]; forbidden: string[] }[] = [
    {
      name: 'GET /activity-log (listActivityLog)',
      path: '',
      allowed: [ACCOUNTS.administration],
      forbidden: [ACCOUNTS.student, ACCOUNTS.teacher, ACCOUNTS.departmentHead, ACCOUNTS.noRole],
    },
    {
      name: 'GET /activity-log/export (exportActivityLog)',
      path: '/export',
      allowed: [ACCOUNTS.administration],
      forbidden: [ACCOUNTS.student, ACCOUNTS.teacher, ACCOUNTS.departmentHead, ACCOUNTS.noRole],
    },
  ];

  describe.each(routes)('$name', ({ path, allowed, forbidden }) => {
    it('sans jeton → 401 AUTH_TOKEN_MISSING', async () => {
      const res = await call(path);
      expect(res.status).toBe(401);
      expect(res.body.code).toBe('AUTH_TOKEN_MISSING');
    });

    it.each(forbidden)('%s (rôle absent de x-roles) → 403 AUTH_FORBIDDEN', async (personId) => {
      const res = await call(path, personId);
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('AUTH_FORBIDDEN');
    });

    it.each(allowed)('%s → 200', async (personId) => {
      const res = await call(path, personId);
      expect(res.status).toBe(200);
    });

    it('un 403 ne valide pas les filtres et n’appelle pas le service', async () => {
      const res = await call(`${path}?category=nope`, ACCOUNTS.teacher);
      expect(res.status).toBe(403);
      expect(service.list).not.toHaveBeenCalled();
      expect(service.exportCsv).not.toHaveBeenCalled();
    });
  });

  describe('paramètres transmis au service', () => {
    it('GET /activity-log : valeurs par défaut (page 1, 25 par page), la page du service telle quelle', async () => {
      const res = await call('', ACCOUNTS.administration).expect(200);
      expect(res.body).toEqual(PAGE);
      expect(service.list).toHaveBeenCalledWith({ page: 1, pageSize: 25 });
    });

    it('GET /activity-log : recherche (espaces retirés), catégorie, date, page', async () => {
      await call(
        '?q=%20PFE-2027%20&category=defense&since=2026-12-01&page=2&pageSize=10&other=x',
        ACCOUNTS.administration,
      ).expect(200);
      expect(service.list).toHaveBeenCalledWith({
        q: 'PFE-2027',
        category: 'defense',
        since: '2026-12-01',
        page: 2,
        pageSize: 10,
      });
    });

    it('GET /activity-log/export : les mêmes filtres, sans pagination ; le fichier CSV en pièce jointe', async () => {
      const res = await call(
        '/export?q=valid%C3%A9&category=setting&since=2026-12-01&page=3',
        ACCOUNTS.administration,
      ).expect(200);
      expect(service.exportCsv).toHaveBeenCalledWith({
        q: 'validé',
        category: 'setting',
        since: '2026-12-01',
      });
      expect(res.headers['content-type']).toBe('text/csv; charset=utf-8');
      expect(res.headers['content-disposition']).toBe('attachment; filename="journal_pfe.csv"');
      expect(res.text).toBe('\uFEFF"Date"');
    });
  });

  describe('validation → 422 VALIDATION_FAILED (le service n’est pas appelé)', () => {
    it.each(['', '/export'])('%s : chaque filtre fautif est signalé, en français', async (path) => {
      const res = await call(
        `${path}?q=${'x'.repeat(101)}&category=SUJET&since=2026-02-30`,
        ACCOUNTS.administration,
      );
      expect(res.status).toBe(422);
      expect(res.body.code).toBe('VALIDATION_FAILED');
      expect(res.body.detail.fields).toEqual([
        {
          path: 'query.q',
          rule: 'MAX_LENGTH',
          message: 'La recherche fait 100 caractères au maximum.',
        },
        {
          path: 'query.category',
          rule: 'NOT_ALLOWED',
          message:
            "Ce type d'opération n'existe pas : subject, assignment, document, defense, access, account ou setting.",
        },
        {
          path: 'query.since',
          rule: 'FORMAT',
          message: 'Saisissez une date valide, au format AAAA-MM-JJ.',
        },
      ]);
      expect(service.list).not.toHaveBeenCalled();
      expect(service.exportCsv).not.toHaveBeenCalled();
    });

    it.each([
      ['page=0', 'query.page', 'MINIMUM'],
      ['page=abc', 'query.page', 'TYPE'],
      ['page=100001', 'query.page', 'MAXIMUM'],
      ['pageSize=0', 'query.pageSize', 'MINIMUM'],
      ['pageSize=101', 'query.pageSize', 'MAXIMUM'],
    ])('GET /activity-log?%s → 422 sur %s (%s)', async (query, path, rule) => {
      const res = await call(`?${query}`, ACCOUNTS.administration);
      expect(res.status).toBe(422);
      expect(res.body.detail.fields).toEqual([{ path, rule, message: expect.any(String) }]);
      expect(service.list).not.toHaveBeenCalled();
    });
  });
});
