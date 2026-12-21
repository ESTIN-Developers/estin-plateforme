import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPfeTestApp } from '../testing/create-pfe-test-app.js';
import { AssignmentsService } from './assignments.service.js';

/**
 * Accès aux routes des affectations (sans base : le service est remplacé par un bouchon).
 * Pour chaque route du contrat : sans jeton → 401, rôle absent de `x-roles` → 403, rôle autorisé →
 * statut du contrat ; et validation des paramètres, de la requête et des corps (422 VALIDATION_FAILED).
 */

const ROW = {
  student: { id: 'etu-0083', firstName: 'Karim', lastName: 'Ouali' },
  promotionId: 'pro-2026-3cs-ia',
  state: 'assigned',
  assignment: {
    id: 3,
    studentId: 'etu-0083',
    subjectRef: 'PFE-2027-001',
    projectId: 3,
    createdAt: '2026-12-12T09:00:00.000Z',
  },
  supervisor: { id: 'ens-0010', firstName: 'Meriem', lastName: 'Lounis' },
  pendingApplications: 0,
};

const PAGE = { data: [ROW], pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 } };
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const service = {
  list: vi.fn(async () => PAGE),
  listChecks: vi.fn(async () => ({ data: [{ code: 'CAPACITY', ok: true, message: 'ok' }] })),
  export: vi.fn(async (_query: { format: 'pdf' | 'xlsx' }) => ({
    fileName: 'etat_affectations_2026-12-17.pdf',
    contentType: 'application/pdf',
    content: Buffer.from('%PDF-1.4\n%%EOF\n', 'latin1'),
  })),
  cancel: vi.fn(async () => undefined),
};

/** Comptes de test de P1 : un par profil, et un compte sans rôle. */
const ACCOUNTS = {
  student: 'etu-0083',
  teacher: 'ens-0010',
  departmentHead: 'ens-0009',
  administration: 'adm-0001',
  noRole: 'tst-0001',
} as const;

const ALL = [ACCOUNTS.student, ACCOUNTS.teacher, ACCOUNTS.departmentHead, ACCOUNTS.administration];
const API = '/api/v1/pfe/assignments';
const REASON = { reason: 'Erreur de saisie' };

describe('API /api/v1/pfe/assignments (accès)', () => {
  let app: INestApplication;
  let tokenFor: (personId: string) => string;

  beforeAll(async () => {
    ({ app, tokenFor } = await createPfeTestApp({
      overrides: [{ provide: AssignmentsService, useValue: service }],
    }));
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  type Method = 'get' | 'post';
  const call = (method: Method, path: string, personId?: string, body?: object) => {
    let req = request(app.getHttpServer())[method](`${API}${path}`);
    if (personId) req = req.set('Authorization', `Bearer ${tokenFor(personId)}`);
    return body ? req.send(body) : req;
  };

  const without = (...ids: string[]) => [...ALL, ACCOUNTS.noRole].filter((id) => !ids.includes(id));

  const routes: {
    name: string;
    method: Method;
    path: string;
    body?: object;
    allowed: string[];
    status: number;
  }[] = [
    {
      name: 'GET /assignments (listAssignments)',
      method: 'get',
      path: '',
      allowed: [ACCOUNTS.administration],
      status: 200,
    },
    {
      name: 'GET /assignments/checks (listAssignmentChecks)',
      method: 'get',
      path: '/checks',
      allowed: [ACCOUNTS.administration],
      status: 200,
    },
    {
      name: 'GET /assignments/export (exportAssignments)',
      method: 'get',
      path: '/export?format=pdf',
      allowed: [ACCOUNTS.administration],
      status: 200,
    },
    {
      name: 'POST /assignments/{assignmentId}/cancellation (cancelAssignment)',
      method: 'post',
      path: '/3/cancellation',
      body: REASON,
      allowed: [ACCOUNTS.administration],
      status: 204,
    },
  ];

  describe.each(routes)('$name', ({ method, path, body, allowed, status }) => {
    it('sans jeton → 401 AUTH_TOKEN_MISSING', async () => {
      const res = await call(method, path, undefined, body);
      expect(res.status).toBe(401);
      expect(res.body.code).toBe('AUTH_TOKEN_MISSING');
    });

    it.each(without(...allowed))(
      '%s (rôle absent de x-roles) → 403 AUTH_FORBIDDEN',
      async (personId) => {
        const res = await call(method, path, personId, body);
        expect(res.status).toBe(403);
        expect(res.body.code).toBe('AUTH_FORBIDDEN');
      },
    );

    it.each(allowed)(`%s → ${status}`, async (personId) => {
      const res = await call(method, path, personId, body);
      expect(res.status).toBe(status);
    });
  });

  describe('paramètres et corps transmis au service', () => {
    const actor = (personId: string) => expect.objectContaining({ personId });

    it('les chemins fixes (checks, export) ne sont pas pris pour un identifiant', async () => {
      await call('get', '/checks', ACCOUNTS.administration).expect(200);
      await call('get', '/export?format=xlsx', ACCOUNTS.administration).expect(200);
      expect(service.listChecks).toHaveBeenCalledTimes(1);
      expect(service.export).toHaveBeenCalledTimes(1);
    });

    it('GET /assignments : filtres, état et page, valeurs par défaut comprises', async () => {
      const res = await call('get', '', ACCOUNTS.administration).expect(200);
      expect(res.body).toEqual(PAGE);
      await call(
        'get',
        '?q=%20ouali%20&promotionId=pro-2026-3cs-ia&teacherId=ens-0010&state=unassigned&page=2&pageSize=10',
        ACCOUNTS.administration,
      ).expect(200);
      expect(service.list.mock.calls).toEqual([
        [{ state: 'all', page: 1, pageSize: 25 }],
        [
          {
            q: 'ouali',
            promotionId: 'pro-2026-3cs-ia',
            teacherId: 'ens-0010',
            state: 'unassigned',
            page: 2,
            pageSize: 10,
          },
        ],
      ]);
    });

    it("GET /assignments/export : le fichier, son type et son nom ; les filtres de l'écran", async () => {
      const pdf = await call('get', '/export?format=pdf&state=pending', ACCOUNTS.administration)
        .responseType('blob')
        .expect(200);
      expect(pdf.headers['content-type']).toBe('application/pdf');
      expect(pdf.headers['content-disposition']).toBe(
        'attachment; filename="etat_affectations_2026-12-17.pdf"',
      );
      expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
      expect(service.export).toHaveBeenCalledWith({ format: 'pdf', state: 'pending' });

      service.export.mockResolvedValueOnce({
        fileName: 'etat_affectations_2026-12-17.xlsx',
        contentType: XLSX,
        content: Buffer.from('PK\u0003\u0004', 'latin1'),
      });
      const xlsx = await call('get', '/export?format=xlsx', ACCOUNTS.administration)
        .responseType('blob')
        .expect(200);
      expect(xlsx.headers['content-type']).toBe(XLSX);
      expect(xlsx.headers['content-disposition']).toMatch(/etat_affectations_.*\.xlsx/);
    });

    it("POST cancellation : l'identifiant et le motif nettoyé", async () => {
      await call('post', '/3/cancellation', ACCOUNTS.administration, {
        reason: '  Erreur de saisie  ',
      }).expect(204);
      expect(service.cancel).toHaveBeenCalledWith(actor('adm-0001'), 3, {
        reason: 'Erreur de saisie',
      });
    });
  });

  describe('validation → 422 VALIDATION_FAILED (le service n’est pas appelé)', () => {
    const expectFields = (res: request.Response, fields: object[]) => {
      expect(res.status).toBe(422);
      expect(res.body.code).toBe('VALIDATION_FAILED');
      expect(res.body.detail.fields).toEqual(fields);
    };

    it('GET /assignments : recherche, promotion, encadrant, état et page hors bornes', async () => {
      const res = await call(
        'get',
        `?q=${'a'.repeat(101)}&promotionId=${'p'.repeat(41)}&teacherId=etu-0083&state=sans&page=0&pageSize=101`,
        ACCOUNTS.administration,
      );
      expectFields(res, [
        {
          path: 'query.q',
          rule: 'MAX_LENGTH',
          message: 'La recherche fait 100 caractères au maximum.',
        },
        {
          path: 'query.promotionId',
          rule: 'MAX_LENGTH',
          message: 'La promotion fait 40 caractères au maximum.',
        },
        {
          path: 'query.teacherId',
          rule: 'FORMAT',
          message: "L'encadrant est désigné par son identifiant (ens-0000).",
        },
        {
          path: 'query.state',
          rule: 'NOT_ALLOWED',
          message: 'État possible : all, assigned, pending, unassigned.',
        },
        { path: 'query.page', rule: 'MINIMUM', message: 'La page va de 1 à 100 000.' },
        {
          path: 'query.pageSize',
          rule: 'MAXIMUM',
          message: "Le nombre d'étudiants par page va de 1 à 100.",
        },
      ]);
      expect(service.list).not.toHaveBeenCalled();
    });

    it('GET /assignments/export : format absent ou inconnu', async () => {
      expectFields(await call('get', '/export', ACCOUNTS.administration), [
        { path: 'query.format', rule: 'REQUIRED', message: 'Choisissez le format PDF ou Excel.' },
      ]);
      expectFields(await call('get', '/export?format=csv&state=x', ACCOUNTS.administration), [
        {
          path: 'query.state',
          rule: 'NOT_ALLOWED',
          message: 'État possible : all, assigned, pending, unassigned.',
        },
        {
          path: 'query.format',
          rule: 'NOT_ALLOWED',
          message: 'Choisissez le format PDF ou Excel.',
        },
      ]);
      expect(service.export).not.toHaveBeenCalled();
    });

    it('POST cancellation : identifiant mal formé, motif absent ou trop court', async () => {
      expectFields(await call('post', '/x/cancellation', ACCOUNTS.administration, REASON), [
        {
          path: 'path.assignmentId',
          rule: 'FORMAT',
          message: "L'identifiant de l'affectation est un entier positif.",
        },
      ]);
      expectFields(await call('post', '/3/cancellation', ACCOUNTS.administration, {}), [
        { path: 'reason', rule: 'REQUIRED', message: "Écrivez le motif de l'annulation." },
      ]);
      expectFields(
        await call('post', '/3/cancellation', ACCOUNTS.administration, { reason: '  Ok  ' }),
        [{ path: 'reason', rule: 'MIN_LENGTH', message: 'Le motif fait au moins 5 caractères.' }],
      );
      expectFields(
        await call('post', '/3/cancellation', ACCOUNTS.administration, { reason: 'M'.repeat(501) }),
        [
          {
            path: 'reason',
            rule: 'MAX_LENGTH',
            message: 'Le motif fait 500 caractères au maximum.',
          },
        ],
      );
      expect(service.cancel).not.toHaveBeenCalled();
    });
  });
});
