import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPfeTestApp } from '../testing/create-pfe-test-app.js';
import { CampaignsService } from './campaigns.service.js';

/**
 * Accès aux routes des campagnes (sans base : le service est remplacé par un bouchon).
 * Pour chaque route du contrat : sans jeton → 401, rôle absent de `x-roles` → 403, rôle autorisé →
 * statut du contrat ; et validation des paramètres et des corps (422 VALIDATION_FAILED).
 */

const CAMPAIGN = {
  id: 1,
  year: 2027,
  status: 'open',
  currentPhase: 'applications',
  proposalsDeadline: '2026-11-30',
  subjectsPublication: '2026-12-07',
  applicationsOpening: '2026-12-07',
  applicationsClosing: '2027-01-15',
  maxApplicationsPerStudent: 3,
  minSubjectsPerTeacher: 2,
  maxSubjectsPerTeacher: 3,
  maxStudentsPerSubject: 2,
  defenseDurationMinutes: 60,
  maxThesisSizeMb: 20,
  maxDocumentSizeMb: 10,
  documentReplacementAllowed: true,
};

const CAMPAIGN_INPUT = {
  proposalsDeadline: '2026-11-30',
  subjectsPublication: '2026-12-07',
  applicationsOpening: '2026-12-07',
  applicationsClosing: '2027-01-15',
  maxApplicationsPerStudent: 3,
  minSubjectsPerTeacher: 2,
  maxSubjectsPerTeacher: 3,
  maxStudentsPerSubject: 2,
  defenseDurationMinutes: 60,
  maxThesisSizeMb: 20,
  maxDocumentSizeMb: 10,
  documentReplacementAllowed: true,
};

const SLOT = { id: 7, date: '2027-06-15', start: '08:30', end: '12:00', defenseCount: 0 };
const SLOT_INPUT = { date: '2027-06-15', start: '08:30', end: '12:00' };

const service = {
  getCurrent: vi.fn(async () => CAMPAIGN),
  updateCurrent: vi.fn(async () => CAMPAIGN),
  listDefenseSlots: vi.fn(async () => ({ data: [{ date: SLOT.date, slots: [SLOT] }] })),
  createDefenseSlot: vi.fn(async () => SLOT),
  deleteDefenseSlot: vi.fn(async () => undefined),
};

/** Comptes de test de P1 : un par profil, et un compte sans rôle. */
const ACCOUNTS = {
  student: 'etu-0083',
  teacher: 'ens-0010',
  departmentHead: 'ens-0009',
  administration: 'adm-0001',
  noRole: 'tst-0001',
} as const;

const API = '/api/v1/pfe/campaigns';

describe('API /api/v1/pfe/campaigns (accès)', () => {
  let app: INestApplication;
  let tokenFor: (personId: string) => string;

  beforeAll(async () => {
    ({ app, tokenFor } = await createPfeTestApp({
      overrides: [{ provide: CampaignsService, useValue: service }],
    }));
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  type Method = 'get' | 'put' | 'post' | 'delete';
  const call = (method: Method, path: string, personId?: string, body?: object) => {
    let req = request(app.getHttpServer())[method](`${API}${path}`);
    if (personId) req = req.set('Authorization', `Bearer ${tokenFor(personId)}`);
    return body ? req.send(body) : req;
  };

  const routes: {
    name: string;
    method: Method;
    path: string;
    body?: object;
    allowed: string[];
    forbidden: string[];
    status: number;
  }[] = [
    {
      name: 'GET /campaigns/current (getCurrentCampaign)',
      method: 'get',
      path: '/current',
      allowed: [
        ACCOUNTS.student,
        ACCOUNTS.teacher,
        ACCOUNTS.departmentHead,
        ACCOUNTS.administration,
      ],
      forbidden: [ACCOUNTS.noRole],
      status: 200,
    },
    {
      name: 'PUT /campaigns/current (updateCurrentCampaign)',
      method: 'put',
      path: '/current',
      body: CAMPAIGN_INPUT,
      allowed: [ACCOUNTS.administration],
      forbidden: [ACCOUNTS.student, ACCOUNTS.teacher, ACCOUNTS.departmentHead, ACCOUNTS.noRole],
      status: 200,
    },
    {
      name: 'GET /campaigns/{campaignId}/defense-slots (listDefenseSlots)',
      method: 'get',
      path: '/current/defense-slots',
      allowed: [ACCOUNTS.administration],
      forbidden: [ACCOUNTS.student, ACCOUNTS.teacher, ACCOUNTS.departmentHead, ACCOUNTS.noRole],
      status: 200,
    },
    {
      name: 'POST /campaigns/{campaignId}/defense-slots (createDefenseSlot)',
      method: 'post',
      path: '/current/defense-slots',
      body: SLOT_INPUT,
      allowed: [ACCOUNTS.administration],
      forbidden: [ACCOUNTS.student, ACCOUNTS.teacher, ACCOUNTS.departmentHead, ACCOUNTS.noRole],
      status: 201,
    },
    {
      name: 'DELETE /campaigns/{campaignId}/defense-slots/{slotId} (deleteDefenseSlot)',
      method: 'delete',
      path: '/current/defense-slots/7',
      allowed: [ACCOUNTS.administration],
      forbidden: [ACCOUNTS.student, ACCOUNTS.teacher, ACCOUNTS.departmentHead, ACCOUNTS.noRole],
      status: 204,
    },
  ];

  describe.each(routes)('$name', ({ method, path, body, allowed, forbidden, status }) => {
    it('sans jeton → 401 AUTH_TOKEN_MISSING', async () => {
      const res = await call(method, path, undefined, body);
      expect(res.status).toBe(401);
      expect(res.body.code).toBe('AUTH_TOKEN_MISSING');
    });

    it.each(forbidden)('%s (rôle absent de x-roles) → 403 AUTH_FORBIDDEN', async (personId) => {
      const res = await call(method, path, personId, body);
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('AUTH_FORBIDDEN');
    });

    it.each(allowed)(`%s → ${status}`, async (personId) => {
      const res = await call(method, path, personId, body);
      expect(res.status).toBe(status);
    });
  });

  describe('paramètres et corps transmis au service', () => {
    it('GET /campaigns/current : la vue du service, telle quelle', async () => {
      const res = await call('get', '/current', ACCOUNTS.student);
      expect(res.body).toEqual(CAMPAIGN);
    });

    it("PUT /campaigns/current : l'acteur (identifiant, rôles, département) et le corps validé", async () => {
      await call('put', '/current', ACCOUNTS.administration, CAMPAIGN_INPUT).expect(200);
      expect(service.updateCurrent).toHaveBeenCalledWith(
        { personId: 'adm-0001', roles: ['administration'], departmentId: null },
        CAMPAIGN_INPUT,
      );
    });

    it('campaignId : `current` ou un entier positif', async () => {
      await call('get', '/current/defense-slots', ACCOUNTS.administration).expect(200);
      await call('get', '/12/defense-slots', ACCOUNTS.administration).expect(200);
      expect(service.listDefenseSlots.mock.calls).toEqual([['current'], [12]]);
    });

    it('POST : la plage validée ; DELETE : la campagne et la plage', async () => {
      await call('post', '/3/defense-slots', ACCOUNTS.administration, SLOT_INPUT).expect(201);
      expect(service.createDefenseSlot).toHaveBeenCalledWith(
        expect.objectContaining({ personId: 'adm-0001' }),
        3,
        SLOT_INPUT,
      );
      await call('delete', '/current/defense-slots/7', ACCOUNTS.administration).expect(204);
      expect(service.deleteDefenseSlot).toHaveBeenCalledWith(
        expect.objectContaining({ personId: 'adm-0001' }),
        'current',
        7,
      );
    });
  });

  describe('validation → 422 VALIDATION_FAILED (le service n’est pas appelé)', () => {
    it.each(['abc', '0', '-1', '1.5', '99999999999'])(
      'campaignId « %s » → 422 sur path.campaignId',
      async (campaignId) => {
        const res = await call('get', `/${campaignId}/defense-slots`, ACCOUNTS.administration);
        expect(res.status).toBe(422);
        expect(res.body.code).toBe('VALIDATION_FAILED');
        expect(res.body.detail.fields).toEqual([
          { path: 'path.campaignId', rule: 'FORMAT', message: expect.any(String) },
        ]);
        expect(service.listDefenseSlots).not.toHaveBeenCalled();
      },
    );

    it.each(['abc', '0', '2.5'])('slotId « %s » → 422 sur path.slotId', async (slotId) => {
      const res = await call('delete', `/current/defense-slots/${slotId}`, ACCOUNTS.administration);
      expect(res.status).toBe(422);
      expect(res.body.detail.fields).toEqual([
        { path: 'path.slotId', rule: 'FORMAT', message: expect.any(String) },
      ]);
      expect(service.deleteDefenseSlot).not.toHaveBeenCalled();
    });

    it('PUT /campaigns/current : chaque champ fautif est signalé, en français', async () => {
      const res = await call('put', '/current', ACCOUNTS.administration, {
        ...CAMPAIGN_INPUT,
        proposalsDeadline: '30/11/2026',
        applicationsClosing: '2027-02-30',
        maxApplicationsPerStudent: 6,
        minSubjectsPerTeacher: 0,
        maxStudentsPerSubject: '2',
        defenseDurationMinutes: 20,
        documentReplacementAllowed: 'oui',
        maxDocumentSizeMb: undefined,
        unknownField: true,
      });

      expect(res.status).toBe(422);
      expect(res.body.code).toBe('VALIDATION_FAILED');
      expect(res.body.detail.fields).toEqual([
        {
          path: 'proposalsDeadline',
          rule: 'FORMAT',
          message: 'Saisissez la date de fin des propositions au format AAAA-MM-JJ.',
        },
        {
          path: 'applicationsClosing',
          rule: 'FORMAT',
          message: 'Saisissez la date de clôture des candidatures au format AAAA-MM-JJ.',
        },
        {
          path: 'maxApplicationsPerStudent',
          rule: 'MAXIMUM',
          message: 'Saisissez un nombre entre 1 et 5.',
        },
        {
          path: 'minSubjectsPerTeacher',
          rule: 'MINIMUM',
          message: 'Saisissez un nombre entre 1 et 5.',
        },
        {
          path: 'maxStudentsPerSubject',
          rule: 'TYPE',
          message: 'Saisissez un nombre entre 1 et 4.',
        },
        {
          path: 'defenseDurationMinutes',
          rule: 'MINIMUM',
          message: 'Une soutenance dure au moins 30 minutes.',
        },
        { path: 'maxDocumentSizeMb', rule: 'REQUIRED', message: 'Saisissez une taille en Mo.' },
        {
          path: 'documentReplacementAllowed',
          rule: 'TYPE',
          message: 'Indiquez si le remplacement des pièces est autorisé.',
        },
        {
          path: 'unknownField',
          rule: 'NOT_ALLOWED',
          message: "Le champ unknownField n'est pas accepté.",
        },
      ]);
      expect(service.updateCurrent).not.toHaveBeenCalled();
    });

    it('PUT /campaigns/current sans corps → 422, tous les champs requis', async () => {
      const res = await call('put', '/current', ACCOUNTS.administration);
      expect(res.status).toBe(422);
      expect(res.body.detail.fields).toHaveLength(12);
      expect(res.body.detail.fields.every((f: { rule: string }) => f.rule === 'REQUIRED')).toBe(
        true,
      );
    });

    it('POST defense-slots : date et heures au format attendu', async () => {
      const res = await call('post', '/current/defense-slots', ACCOUNTS.administration, {
        date: '2027-6-15',
        start: '8:30',
        end: '24:00',
      });
      expect(res.status).toBe(422);
      expect(res.body.detail.fields).toEqual([
        { path: 'date', rule: 'FORMAT', message: 'Saisissez la date au format AAAA-MM-JJ.' },
        { path: 'start', rule: 'FORMAT', message: "Saisissez l'heure de début au format HH:MM." },
        { path: 'end', rule: 'FORMAT', message: "Saisissez l'heure de fin au format HH:MM." },
      ]);
      expect(service.createDefenseSlot).not.toHaveBeenCalled();
    });

    it.each([
      '2027-02-30',
      '2027-02-32',
      '2027-13-01',
      '0000-01-01',
      '2027-06-15T08:30:00Z',
      20270615,
    ])('date inexistante ou mal formée « %s » → 422 FORMAT (jamais 500)', async (date) => {
      const res = await call('post', '/current/defense-slots', ACCOUNTS.administration, {
        ...SLOT_INPUT,
        date,
      });
      expect(res.status).toBe(422);
      expect(res.body.detail.fields).toEqual([
        { path: 'date', rule: 'FORMAT', message: 'Saisissez la date au format AAAA-MM-JJ.' },
      ]);
    });
  });
});
