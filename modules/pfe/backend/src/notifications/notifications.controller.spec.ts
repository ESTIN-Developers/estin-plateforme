import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPfeTestApp } from '../testing/create-pfe-test-app.js';
import { NOTIFICATION_SETTING_EVENTS } from './notifications.dto.js';
import { NotificationsService } from './notifications.service.js';

/**
 * Accès aux routes des avis (tag `notifications` du contrat), sans base : le service est remplacé
 * par un bouchon. Pour chaque route : sans jeton → 401, rôle absent de `x-roles` → 403, rôle
 * autorisé → statut du contrat ; paramètres, chemin et corps validés (422, le service n'est pas
 * appelé). L'acteur vient toujours du jeton : jamais d'identifiant de personne dans le chemin.
 */

const NOTIFICATION = {
  id: 5,
  event: 'SUJET_DECISION',
  message: 'Votre sujet PFE-2027-001 est validé.',
  link: '/pfe/enseignant/sujets/PFE-2027-001',
  createdAt: '2026-12-17T08:00:00.000Z',
  read: false,
};
const PAGE = {
  data: [NOTIFICATION],
  pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 },
};
const SETTINGS = { events: NOTIFICATION_SETTING_EVENTS.map((key) => ({ key, enabled: true })) };
const SETTINGS_INPUT = {
  events: [
    { key: 'PIECE_DEPOSEE', enabled: false },
    { key: 'AUTORISATION_DEPOSEE', enabled: true },
  ],
};

const service = {
  list: vi.fn(async () => PAGE),
  markAllRead: vi.fn(async () => undefined),
  markRead: vi.fn(async () => undefined),
  getSettings: vi.fn(async () => SETTINGS),
  updateSettings: vi.fn(async () => SETTINGS),
};

const ACCOUNTS = {
  student: 'etu-0083',
  teacher: 'ens-0010',
  departmentHead: 'ens-0009',
  administration: 'adm-0001',
  noRole: 'tst-0001',
} as const;
const ALL = [ACCOUNTS.student, ACCOUNTS.teacher, ACCOUNTS.departmentHead, ACCOUNTS.administration];

const API = '/api/v1/pfe/notifications';

describe('API /api/v1/pfe/notifications (accès)', () => {
  let app: INestApplication;
  let tokenFor: (personId: string) => string;

  beforeAll(async () => {
    ({ app, tokenFor } = await createPfeTestApp({
      overrides: [{ provide: NotificationsService, useValue: service }],
    }));
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  type Method = 'get' | 'post' | 'put';
  const call = (method: Method, path: string, personId?: string, body?: object) => {
    let req = request(app.getHttpServer())[method](`${API}${path}`);
    if (personId) req = req.set('Authorization', `Bearer ${tokenFor(personId)}`);
    return body ? req.send(body) : req;
  };
  const without = (...ids: string[]) => [...ALL, ACCOUNTS.noRole].filter((id) => !ids.includes(id));
  const actor = (personId: string) => expect.objectContaining({ personId });

  const routes: {
    name: string;
    method: Method;
    path: string;
    body?: object;
    allowed: string[];
    status: number;
  }[] = [
    {
      name: 'GET /notifications (listNotifications)',
      method: 'get',
      path: '',
      allowed: ALL,
      status: 200,
    },
    {
      name: 'POST /notifications/read (markAllNotificationsRead)',
      method: 'post',
      path: '/read',
      allowed: ALL,
      status: 204,
    },
    {
      name: 'POST /notifications/{notificationId}/read (markNotificationRead)',
      method: 'post',
      path: '/5/read',
      allowed: ALL,
      status: 204,
    },
    {
      name: 'GET /notifications/settings (getNotificationSettings)',
      method: 'get',
      path: '/settings',
      allowed: [ACCOUNTS.administration],
      status: 200,
    },
    {
      name: 'PUT /notifications/settings (updateNotificationSettings)',
      method: 'put',
      path: '/settings',
      body: SETTINGS_INPUT,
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

  describe('acteur et paramètres transmis au service', () => {
    it.each(ALL)(
      'GET /notifications : les avis de %s (identité du jeton), page par défaut',
      async (personId) => {
        const res = await call('get', '', personId).expect(200);
        expect(res.body).toEqual(PAGE);
        expect(service.list).toHaveBeenCalledWith(actor(personId), { page: 1, pageSize: 25 });
      },
    );

    it('GET /notifications?page=2&pageSize=10', async () => {
      await call('get', '?page=2&pageSize=10', ACCOUNTS.student).expect(200);
      expect(service.list).toHaveBeenCalledWith(actor(ACCOUNTS.student), {
        page: 2,
        pageSize: 10,
      });
    });

    it('POST /notifications/read : tous les avis de l’acteur, réponse vide', async () => {
      const res = await call('post', '/read', ACCOUNTS.teacher).expect(204);
      expect(res.text).toBe('');
      expect(service.markAllRead).toHaveBeenCalledWith(actor(ACCOUNTS.teacher));
      expect(service.markRead).not.toHaveBeenCalled();
    });

    it('POST /notifications/42/read : l’acteur et l’identifiant de l’avis', async () => {
      await call('post', '/42/read', ACCOUNTS.student).expect(204);
      expect(service.markRead).toHaveBeenCalledWith(actor(ACCOUNTS.student), 42);
      expect(service.markAllRead).not.toHaveBeenCalled();
    });

    it('GET /notifications/settings : les réglages du service, tels quels', async () => {
      const res = await call('get', '/settings', ACCOUNTS.administration).expect(200);
      expect(res.body).toEqual(SETTINGS);
    });

    it('PUT /notifications/settings : l’acteur et le corps validé', async () => {
      const res = await call('put', '/settings', ACCOUNTS.administration, SETTINGS_INPUT).expect(
        200,
      );
      expect(res.body).toEqual(SETTINGS);
      expect(service.updateSettings).toHaveBeenCalledWith(
        actor(ACCOUNTS.administration),
        SETTINGS_INPUT,
      );
    });
  });

  describe('validation → 422 VALIDATION_FAILED (le service n’est pas appelé)', () => {
    it.each(['abc', '0', '-1', '2.5', '99999999999'])(
      'notificationId « %s » → 422 sur path.notificationId',
      async (id) => {
        const res = await call('post', `/${id}/read`, ACCOUNTS.student);
        expect(res.status).toBe(422);
        expect(res.body.code).toBe('VALIDATION_FAILED');
        expect(res.body.detail.fields).toEqual([
          {
            path: 'path.notificationId',
            rule: 'FORMAT',
            message: "L'identifiant de l'avis est un entier positif.",
          },
        ]);
        expect(service.markRead).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['page=0', 'query.page', 'MINIMUM', 'La page va de 1 à 100 000.'],
      ['page=x', 'query.page', 'TYPE', 'La page va de 1 à 100 000.'],
      ['pageSize=101', 'query.pageSize', 'MAXIMUM', "Le nombre d'avis par page va de 1 à 100."],
    ])('GET /notifications?%s → 422 sur %s', async (query, path, rule, message) => {
      const res = await call('get', `?${query}`, ACCOUNTS.teacher);
      expect(res.status).toBe(422);
      expect(res.body.detail.fields).toEqual([{ path, rule, message }]);
      expect(service.list).not.toHaveBeenCalled();
    });

    it('PUT /notifications/settings : chaque élément fautif est signalé, en français', async () => {
      const res = await call('put', '/settings', ACCOUNTS.administration, {
        events: [
          { key: 'INCONNU', enabled: true },
          { key: 'SUJET_DECISION', enabled: 'oui' },
          { key: 'AUTORISATION_DEPOSEE' },
          'DOSSIER_ARCHIVE',
          { key: 'DOSSIER_ARCHIVE', enabled: false, email: true },
          // Rappel de pièce : toujours délivré (R39), absent des réglages
          { key: 'RAPPEL_PIECE', enabled: false },
        ],
        sender: 'Scolarité',
      });
      expect(res.status).toBe(422);
      expect(res.body.code).toBe('VALIDATION_FAILED');
      expect(res.body.detail.fields).toEqual([
        {
          path: 'events[0].key',
          rule: 'NOT_ALLOWED',
          message: "Cet événement n'existe pas dans les réglages des avis.",
        },
        {
          path: 'events[1].enabled',
          rule: 'TYPE',
          message: "Indiquez si l'événement donne lieu à un avis.",
        },
        {
          path: 'events[2].enabled',
          rule: 'REQUIRED',
          message: "Indiquez si l'événement donne lieu à un avis.",
        },
        {
          path: 'events[3]',
          rule: 'TYPE',
          message: 'Chaque événement est un objet { key, enabled }.',
        },
        {
          path: 'events[4].email',
          rule: 'NOT_ALLOWED',
          message: "Le champ email n'est pas accepté.",
        },
        {
          path: 'events[5].key',
          rule: 'NOT_ALLOWED',
          message: "Cet événement n'existe pas dans les réglages des avis.",
        },
        { path: 'sender', rule: 'NOT_ALLOWED', message: "Le champ sender n'est pas accepté." },
      ]);
      expect(service.updateSettings).not.toHaveBeenCalled();
    });

    it('PUT /notifications/settings : sans corps, sans liste ou liste trop longue', async () => {
      const empty = await call('put', '/settings', ACCOUNTS.administration);
      expect(empty.status).toBe(422);
      expect(empty.body.detail.fields).toEqual([
        {
          path: 'events',
          rule: 'REQUIRED',
          message: 'Donnez la liste des événements { key, enabled }.',
        },
      ]);

      const notAList = await call('put', '/settings', ACCOUNTS.administration, {
        events: { SUJET_DECISION: true },
      });
      expect(notAList.body.detail.fields).toEqual([
        {
          path: 'events',
          rule: 'TYPE',
          message: 'Donnez la liste des événements { key, enabled }.',
        },
      ]);

      const tooMany = await call('put', '/settings', ACCOUNTS.administration, {
        events: [...NOTIFICATION_SETTING_EVENTS, 'SUJET_DECISION'].map((key) => ({
          key,
          enabled: true,
        })),
      });
      expect(tooMany.body.detail.fields).toEqual([
        {
          path: 'events',
          rule: 'MAX_ITEMS',
          message: `La liste compte ${NOTIFICATION_SETTING_EVENTS.length} événements au maximum.`,
        },
      ]);
      expect(service.updateSettings).not.toHaveBeenCalled();
    });

    it('PUT /notifications/settings : une liste vide est acceptée (rien ne change)', async () => {
      await call('put', '/settings', ACCOUNTS.administration, { events: [] }).expect(200);
      expect(service.updateSettings).toHaveBeenCalledWith(actor(ACCOUNTS.administration), {
        events: [],
      });
    });
  });
});
