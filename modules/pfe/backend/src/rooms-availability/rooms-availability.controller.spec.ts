import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPfeTestApp } from '../testing/create-pfe-test-app.js';
import { RoomsAvailabilityService } from './rooms-availability.service.js';

/**
 * Accès aux routes des salles ouvertes aux soutenances (tag `rooms-availability` du contrat), sans
 * base : le service est remplacé par un bouchon. Pour chaque route : sans jeton → 401, rôle absent de
 * `x-roles` → 403, rôle autorisé → statut du contrat ; puis validation (422) avant tout appel.
 */

const ROOM = {
  roomId: 'sal-c101',
  label: 'Salle C101',
  capacity: 30,
  available: false,
  equipment: null,
  remark: 'En travaux',
};

const service = {
  list: vi.fn(async () => ({ data: [ROOM] })),
  set: vi.fn(async () => ROOM),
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

describe('API /api/v1/pfe/rooms-availability (accès)', () => {
  let app: INestApplication;
  let tokenFor: (personId: string) => string;

  beforeAll(async () => {
    ({ app, tokenFor } = await createPfeTestApp({
      overrides: [{ provide: RoomsAvailabilityService, useValue: service }],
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
      name: 'GET /rooms-availability (listRoomsAvailability)',
      method: 'get',
      path: '/rooms-availability',
      allowed: [ACCOUNTS.administration],
      status: 200,
    },
    {
      name: 'PUT /rooms-availability/{roomId} (setRoomAvailability)',
      method: 'put',
      path: '/rooms-availability/sal-c101',
      body: { available: false },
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

  describe('paramètres et corps transmis au service', () => {
    const actor = (personId: string) => expect.objectContaining({ personId });

    it('GET : la liste des salles', async () => {
      const res = await call('get', '/rooms-availability', ACCOUNTS.administration).expect(200);
      expect(res.body).toEqual({ data: [ROOM] });
    });

    it("PUT : l'acteur, la salle et le corps nettoyé (équipement et remarque facultatifs)", async () => {
      const res = await call('put', '/rooms-availability/sal-c101', ACCOUNTS.administration, {
        available: false,
        remark: '  En travaux ',
      }).expect(200);
      expect(res.body).toEqual(ROOM);
      await call('put', '/rooms-availability/sal-c101', ACCOUNTS.administration, {
        available: true,
        equipment: 'Vidéoprojecteur',
        remark: '',
      }).expect(200);
      expect(service.set.mock.calls).toEqual([
        [actor('adm-0001'), 'sal-c101', { available: false, remark: 'En travaux' }],
        [
          actor('adm-0001'),
          'sal-c101',
          { available: true, equipment: 'Vidéoprojecteur', remark: '' },
        ],
      ]);
    });
  });

  describe('validation (le service n’est pas appelé)', () => {
    const expectFields = (res: request.Response, fields: object[]) => {
      expect(res.status).toBe(422);
      expect(res.body.code).toBe('VALIDATION_FAILED');
      expect(res.body.detail.fields).toEqual(fields);
    };

    it.each(['c101', 'ens-0002', `sal-${'x'.repeat(37)}`])(
      'PUT %s : identifiant mal formé → 422 path.roomId',
      async (roomId) => {
        expectFields(
          await call('put', `/rooms-availability/${roomId}`, ACCOUNTS.administration, {
            available: true,
          }),
          [
            {
              path: 'path.roomId',
              rule: 'FORMAT',
              message: "L'identifiant de la salle commence par sal- (40 caractères au maximum).",
            },
          ],
        );
        expect(service.set).not.toHaveBeenCalled();
      },
    );

    it('PUT : available absent, équipement ou remarque trop longs, champ inconnu → 422', async () => {
      expectFields(
        await call('put', '/rooms-availability/sal-c101', ACCOUNTS.administration, {
          equipment: 'x'.repeat(201),
          remark: 'x'.repeat(201),
          capacity: 30,
        }),
        [
          {
            path: 'available',
            rule: 'REQUIRED',
            message: 'Indiquez si la salle est ouverte aux soutenances (true ou false).',
          },
          {
            path: 'equipment',
            rule: 'MAX_LENGTH',
            message: "L'équipement fait 200 caractères au maximum.",
          },
          {
            path: 'remark',
            rule: 'MAX_LENGTH',
            message: 'La remarque fait 200 caractères au maximum.',
          },
          {
            path: 'capacity',
            rule: 'NOT_ALLOWED',
            message: "Le champ capacity n'est pas accepté.",
          },
        ],
      );
      expect(service.set).not.toHaveBeenCalled();
    });
  });
});
