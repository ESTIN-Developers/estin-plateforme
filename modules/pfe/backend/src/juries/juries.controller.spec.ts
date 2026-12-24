import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DefensesService } from '../defenses/defenses.service.js';
import { createPfeTestApp } from '../testing/create-pfe-test-app.js';
import { JuriesService } from './juries.service.js';

/**
 * Accès aux routes des jurys (tag `juries` du contrat), sans base : les services sont remplacés par
 * des bouchons. Pour chaque route : sans jeton → 401, rôle absent de `x-roles` → 403, rôle autorisé
 * → statut du contrat ; puis validation (422) avant tout appel au service.
 */

const ELIGIBILITY = {
  teacherId: 'ens-0002',
  teacher: { id: 'ens-0002', firstName: 'Rayan', lastName: 'Yahiaoui' },
  allowed: false,
};

const juries = {
  listEligibility: vi.fn(async () => ({ data: [ELIGIBILITY] })),
  setEligibility: vi.fn(async () => ELIGIBILITY),
};
const defenses = {
  listMine: vi.fn(async () => ({ data: [] })),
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

describe('API /api/v1/pfe/juries (accès)', () => {
  let app: INestApplication;
  let tokenFor: (personId: string) => string;

  beforeAll(async () => {
    ({ app, tokenFor } = await createPfeTestApp({
      overrides: [
        { provide: JuriesService, useValue: juries },
        { provide: DefensesService, useValue: defenses },
      ],
    }));
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  type Method = 'get' | 'put';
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
      name: 'GET /juries/mine (listMyJuries)',
      method: 'get',
      path: '/juries/mine',
      allowed: [ACCOUNTS.teacher, ACCOUNTS.departmentHead],
      status: 200,
    },
    {
      name: 'GET /juries/eligibility (listJuryEligibility)',
      method: 'get',
      path: '/juries/eligibility',
      allowed: [ACCOUNTS.administration],
      status: 200,
    },
    {
      name: 'PUT /juries/eligibility/{teacherId} (setJuryEligibility)',
      method: 'put',
      path: '/juries/eligibility/ens-0002',
      body: { allowed: false },
      allowed: [ACCOUNTS.administration],
      status: 200,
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

  describe('paramètres et corps transmis aux services', () => {
    const actor = (personId: string) => expect.objectContaining({ personId });

    it("GET /juries/mine : soutenances de l'enseignant connecté", async () => {
      expect((await call('get', '/juries/mine', ACCOUNTS.departmentHead).expect(200)).body).toEqual(
        { data: [] },
      );
      expect(defenses.listMine).toHaveBeenCalledWith(actor('ens-0009'));
    });

    it('les chemins fixes (eligibility) ne sont pas pris pour un enseignant', async () => {
      const res = await call('get', '/juries/eligibility', ACCOUNTS.administration).expect(200);
      expect(res.body).toEqual({ data: [ELIGIBILITY] });
      expect(juries.listEligibility).toHaveBeenCalledWith();
    });

    it("PUT eligibility : l'acteur, l'enseignant et la décision", async () => {
      const res = await call('put', '/juries/eligibility/ens-0002', ACCOUNTS.administration, {
        allowed: false,
      }).expect(200);
      expect(res.body).toEqual(ELIGIBILITY);
      expect(juries.setEligibility).toHaveBeenCalledWith(actor('adm-0001'), 'ens-0002', {
        allowed: false,
      });
    });
  });

  describe('validation (le service n’est pas appelé)', () => {
    const expectFields = (res: request.Response, fields: object[]) => {
      expect(res.status).toBe(422);
      expect(res.body.code).toBe('VALIDATION_FAILED');
      expect(res.body.detail.fields).toEqual(fields);
    };

    it.each(['ens-12', 'etu-0083', 'ens-00021', 'ENS-0002'])(
      'PUT eligibility/%s : identifiant mal formé → 422 path.teacherId',
      async (teacherId) => {
        expectFields(
          await call('put', `/juries/eligibility/${teacherId}`, ACCOUNTS.administration, {
            allowed: true,
          }),
          [
            {
              path: 'path.teacherId',
              rule: 'FORMAT',
              message: "L'identifiant de l'enseignant est de la forme ens-NNNN.",
            },
          ],
        );
        expect(juries.setEligibility).not.toHaveBeenCalled();
      },
    );

    it('PUT eligibility : allowed absent ou pas un booléen, champ inconnu → 422', async () => {
      const message = "Indiquez si l'enseignant peut siéger aux jurys (true ou false).";
      expectFields(await call('put', '/juries/eligibility/ens-0002', ACCOUNTS.administration, {}), [
        { path: 'allowed', rule: 'REQUIRED', message },
      ]);
      expectFields(
        await call('put', '/juries/eligibility/ens-0002', ACCOUNTS.administration, {
          allowed: 'oui',
          teacherId: 'ens-0003',
        }),
        [
          { path: 'allowed', rule: 'TYPE', message },
          {
            path: 'teacherId',
            rule: 'NOT_ALLOWED',
            message: "Le champ teacherId n'est pas accepté.",
          },
        ],
      );
      expect(juries.setEligibility).not.toHaveBeenCalled();
    });
  });
});
