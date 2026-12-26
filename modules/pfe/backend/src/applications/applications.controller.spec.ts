import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPfeTestApp } from '../testing/create-pfe-test-app.js';
import { ApplicationsService } from './applications.service.js';

/**
 * Accès aux routes des candidatures (sans base : le service est remplacé par un bouchon).
 * Pour chaque route du contrat : sans jeton → 401, rôle absent de `x-roles` → 403, rôle autorisé →
 * statut du contrat ; et validation des paramètres, de la requête et des corps (422 VALIDATION_FAILED).
 */

const SUMMARY = {
  ref: 'PFE-2027-001',
  title: 'Détection de fraudes',
  domain: 'Intelligence artificielle',
  status: 'validated',
  supervisor: { id: 'ens-0010', firstName: 'Meriem', lastName: 'Lounis' },
  capacity: 2,
  placesLeft: 2,
  applicationCount: 1,
  updatedAt: '2026-12-01T10:00:00.000Z',
};

const APPLICATION = {
  id: 7,
  status: 'pending',
  subject: SUMMARY,
  student: { id: 'etu-0083', firstName: 'Karim', lastName: 'Ouali' },
  message: null,
  rejectionReason: null,
  createdAt: '2026-12-10T09:00:00.000Z',
};

const ASSIGNMENT = {
  id: 3,
  studentId: 'etu-0083',
  subjectRef: 'PFE-2027-001',
  projectId: 3,
  createdAt: '2026-12-12T09:00:00.000Z',
};

const service = {
  create: vi.fn(async () => APPLICATION),
  listMine: vi.fn(async () => ({ data: [APPLICATION] })),
  listReceived: vi.fn(async () => ({ data: [APPLICATION] })),
  withdraw: vi.fn(async () => ({ ...APPLICATION, status: 'withdrawn' })),
  accept: vi.fn(async () => ASSIGNMENT),
  reject: vi.fn(async () => undefined),
};

/** Comptes de test de P1 : un par profil, et un compte sans rôle. */
const ACCOUNTS = {
  student: 'etu-0083',
  teacher: 'ens-0010',
  /** Enseignant et chef de département (deux rôles). */
  departmentHead: 'ens-0009',
  administration: 'adm-0001',
  noRole: 'tst-0001',
} as const;

const ALL = [ACCOUNTS.student, ACCOUNTS.teacher, ACCOUNTS.departmentHead, ACCOUNTS.administration];
const TEACHERS = [ACCOUNTS.teacher, ACCOUNTS.departmentHead];
const API = '/api/v1/pfe/applications';
const INPUT = { subjectRef: 'PFE-2027-001', message: 'Motivé.', conditionsAccepted: true };

describe('API /api/v1/pfe/applications (accès)', () => {
  let app: INestApplication;
  let tokenFor: (personId: string) => string;

  beforeAll(async () => {
    ({ app, tokenFor } = await createPfeTestApp({
      overrides: [{ provide: ApplicationsService, useValue: service }],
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
      name: 'POST /applications (createApplication)',
      method: 'post',
      path: '',
      body: INPUT,
      allowed: [ACCOUNTS.student],
      status: 201,
    },
    {
      name: 'GET /applications/mine (listMyApplications)',
      method: 'get',
      path: '/mine',
      allowed: [ACCOUNTS.student],
      status: 200,
    },
    {
      name: 'GET /applications/received (listReceivedApplications)',
      method: 'get',
      path: '/received',
      allowed: TEACHERS,
      status: 200,
    },
    {
      name: 'POST /applications/{applicationId}/withdrawal (withdrawApplication)',
      method: 'post',
      path: '/7/withdrawal',
      allowed: [ACCOUNTS.student],
      status: 200,
    },
    {
      name: 'POST /applications/{applicationId}/acceptance (acceptApplication)',
      method: 'post',
      path: '/7/acceptance',
      allowed: TEACHERS,
      status: 200,
    },
    {
      name: 'POST /applications/{applicationId}/rejection (rejectApplication)',
      method: 'post',
      path: '/7/rejection',
      body: { reason: 'Profil trop éloigné du sujet.' },
      allowed: TEACHERS,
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

    it('les chemins fixes (mine, received) ne sont pas pris pour un identifiant', async () => {
      await call('get', '/mine', ACCOUNTS.student).expect(200);
      await call('get', '/received', ACCOUNTS.teacher).expect(200);
      expect(service.listMine).toHaveBeenCalledWith(actor('etu-0083'));
      expect(service.listReceived).toHaveBeenCalledWith(actor('ens-0010'), {});
    });

    it('POST /applications : le corps validé (textes nettoyés, champs facultatifs absents)', async () => {
      const res = await call('post', '', ACCOUNTS.student, {
        subjectRef: ' PFE-2027-001 ',
        message: '  Motivé.  ',
      }).expect(201);
      expect(res.body).toEqual(APPLICATION);
      expect(service.create).toHaveBeenCalledWith(actor('etu-0083'), {
        subjectRef: 'PFE-2027-001',
        message: 'Motivé.',
      });
    });

    it('GET /applications/received : la cote et le statut', async () => {
      await call(
        'get',
        '/received?subjectRef=PFE-2027-001&status=pending',
        ACCOUNTS.teacher,
      ).expect(200);
      expect(service.listReceived).toHaveBeenCalledWith(actor('ens-0010'), {
        subjectRef: 'PFE-2027-001',
        status: 'pending',
      });
    });

    it("les décisions reçoivent l'identifiant (entier) et, pour un refus, le motif facultatif", async () => {
      await call('post', '/7/withdrawal', ACCOUNTS.student).expect(200);
      expect(service.withdraw).toHaveBeenCalledWith(actor('etu-0083'), 7);
      const accepted = await call('post', '/7/acceptance', ACCOUNTS.departmentHead).expect(200);
      expect(accepted.body).toEqual(ASSIGNMENT);
      expect(service.accept).toHaveBeenCalledWith(actor('ens-0009'), 7);
      await call('post', '/7/rejection', ACCOUNTS.teacher).expect(204);
      await call('post', '/8/rejection', ACCOUNTS.teacher, { reason: '  Trop tard.  ' }).expect(
        204,
      );
      expect(service.reject.mock.calls).toEqual([
        [actor('ens-0010'), 7, {}],
        [actor('ens-0010'), 8, { reason: 'Trop tard.' }],
      ]);
    });
  });

  describe('validation → 422 VALIDATION_FAILED (le service n’est pas appelé)', () => {
    const expectFields = (res: request.Response, fields: object[]) => {
      expect(res.status).toBe(422);
      expect(res.body.code).toBe('VALIDATION_FAILED');
      expect(res.body.detail.fields).toEqual(fields);
    };

    it.each([
      ['/0/withdrawal', ACCOUNTS.student],
      ['/abc/acceptance', ACCOUNTS.teacher],
      ['/2147483648/rejection', ACCOUNTS.teacher],
    ])(
      'identifiant de candidature mal formé (%s) → 422 sur path.applicationId',
      async (path, personId) => {
        const res = await call('post', path, personId);
        expectFields(res, [
          {
            path: 'path.applicationId',
            rule: 'FORMAT',
            message: "L'identifiant de la candidature est un entier positif.",
          },
        ]);
        expect(service.withdraw).not.toHaveBeenCalled();
        expect(service.accept).not.toHaveBeenCalled();
        expect(service.reject).not.toHaveBeenCalled();
      },
    );

    it('POST /applications : cote absente, message trop long, acceptation mal formée, champ inconnu', async () => {
      const res = await call('post', '', ACCOUNTS.student, {
        message: 'M'.repeat(801),
        conditionsAccepted: 'oui',
        studentId: 'etu-0001',
      });
      expectFields(res, [
        { path: 'subjectRef', rule: 'REQUIRED', message: 'Indiquez le sujet.' },
        {
          path: 'message',
          rule: 'MAX_LENGTH',
          message: 'Le message doit faire 800 caractères au maximum.',
        },
        {
          path: 'conditionsAccepted',
          rule: 'TYPE',
          message: 'Indiquez si vous acceptez les conditions particulières du sujet.',
        },
        {
          path: 'studentId',
          rule: 'NOT_ALLOWED',
          message: "Le champ studentId n'est pas accepté.",
        },
      ]);
      expectFields(await call('post', '', ACCOUNTS.student, { subjectRef: 'X'.repeat(31) }), [
        {
          path: 'subjectRef',
          rule: 'MAX_LENGTH',
          message: 'La cote du sujet fait 30 caractères au maximum.',
        },
      ]);
      expect(service.create).not.toHaveBeenCalled();
    });

    it('GET /applications/received : statut inconnu, cote trop longue', async () => {
      const res = await call(
        'get',
        `/received?status=EN_ATTENTE&subjectRef=${'X'.repeat(31)}`,
        ACCOUNTS.teacher,
      );
      expectFields(res, [
        {
          path: 'query.subjectRef',
          rule: 'MAX_LENGTH',
          message: 'La cote du sujet fait 30 caractères au maximum.',
        },
        {
          path: 'query.status',
          rule: 'NOT_ALLOWED',
          message: 'Statut possible : pending, accepted, rejected, withdrawn.',
        },
      ]);
      expect(service.listReceived).not.toHaveBeenCalled();
    });

    it('POST rejection : motif trop long ou mal formé', async () => {
      expectFields(
        await call('post', '/7/rejection', ACCOUNTS.teacher, { reason: 'M'.repeat(501) }),
        [
          {
            path: 'reason',
            rule: 'MAX_LENGTH',
            message: 'Le motif fait 500 caractères au maximum.',
          },
        ],
      );
      expectFields(await call('post', '/7/rejection', ACCOUNTS.teacher, { reason: 12 }), [
        { path: 'reason', rule: 'TYPE', message: 'Le motif est un texte.' },
      ]);
      expect(service.reject).not.toHaveBeenCalled();
    });
  });
});
