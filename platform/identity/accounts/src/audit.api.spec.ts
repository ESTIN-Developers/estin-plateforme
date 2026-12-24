import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { IdentityAuthModule } from '@estin/identity-auth';
import { createTestTokenIssuer, type TestAccountId } from '@estin/identity-auth/testing';
import { configureApp } from '@estin/shell-nest';
import { IdentityAccountsModule } from './accounts.module.js';
import { InMemoryAccountDirectory, InMemoryAuditStore } from './testing/index.js';

const tokens = createTestTokenIssuer();
const auth = (id: TestAccountId) => ({ Authorization: `Bearer ${tokens.tokenFor(id)}` });
const ADMIN = auth('adm-0001');

function seed() {
  return new InMemoryAccountDirectory([
    {
      personId: 'adm-0001',
      firstName: 'Sofiane',
      lastName: 'Test-Scolarite',
      roles: ['administration'],
    },
    {
      personId: 'ens-0009',
      firstName: 'Idir',
      lastName: 'Saidi',
      roles: ['teacher', 'department-head'],
      departmentId: 'dep-0002',
    },
    {
      personId: 'ens-0010',
      firstName: 'Meriem',
      lastName: 'Lounis',
      roles: ['teacher'],
      departmentId: 'dep-0002',
    },
    {
      personId: 'etu-0001',
      firstName: 'Idir',
      lastName: 'Boukhalfa',
      roles: ['student'],
      departmentId: 'dep-0001',
    },
    {
      personId: 'etu-0083',
      firstName: 'Karim',
      lastName: 'Ouali',
      roles: ['student'],
      departmentId: 'dep-0002',
    },
  ]);
}

let app: INestApplication;
let directory: InMemoryAccountDirectory;
let store: InMemoryAuditStore;

beforeAll(async () => {
  directory = seed();
  store = new InMemoryAuditStore();
  const moduleRef = await Test.createTestingModule({
    imports: [
      IdentityAuthModule.forRoot(tokens.moduleOptions),
      // Délégation : chaque test remplace l'annuaire et le magasin sans recréer l'application.
      IdentityAccountsModule.forRoot({
        directory: {
          list: (q) => directory.list(q),
          findByPersonId: (id) => directory.findByPersonId(id),
          findByEmail: (e) => directory.findByEmail(e),
          create: (a) => directory.create(a),
          update: (id, c) => directory.update(id, c),
          endSessions: (id) => directory.endSessions(id),
        },
        auditStore: {
          record: (event) => store.record(event),
          list: (q) => store.list(q),
        },
      }),
    ],
  }).compile();
  app = configureApp(moduleRef.createNestApplication({ logger: false }));
  await app.init();
});

afterAll(async () => {
  await app.close();
});

beforeEach(() => {
  directory = seed();
  store = new InMemoryAuditStore();
});

const server = () => app.getHttpServer();
const listAudit = (query = '', headers = ADMIN) =>
  request(server()).get(`/api/v1/identity/audit-events${query}`).set(headers);

describe('accès au journal réservé aux administrateurs (A1-06)', () => {
  it('sans jeton → 401', async () => {
    const response = await request(server()).get('/api/v1/identity/audit-events');
    expect(response.status).toBe(401);
    expect(response.body.code).toBe('AUTH_TOKEN_MISSING');
  });

  it.each(['etu-0083', 'ens-0010', 'ens-0009', 'tst-0001'] as const)(
    '%s (non administrateur) → 403',
    async (who) => {
      const response = await listAudit('', auth(who));
      expect(response.status).toBe(403);
      expect(response.body).toMatchObject({
        code: 'AUTH_FORBIDDEN',
        detail: { requiredRoles: ['administration'] },
      });
    },
  );
});

describe('chaque action sensible produit exactement une entrée', () => {
  it('création : une entrée avec acteur, cible, diff, date et X-Request-Id — sans secret', async () => {
    const created = await request(server())
      .post('/api/v1/identity/accounts')
      .set(ADMIN)
      .set('X-Request-Id', 'req-audit-0001')
      .send({
        personId: 'etu-0107',
        firstName: 'Lyna',
        lastName: 'Aït Ahmed',
        email: 'etu-0107@estin.dz',
        role: 'student',
        departmentId: 'dep-0002',
      });
    expect(created.status).toBe(201);

    const response = await listAudit();
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ page: 1, pageSize: 20, total: 1 });
    expect(response.body.items).toHaveLength(1);
    expect(response.body.items[0]).toMatchObject({
      action: 'account.created',
      actor: 'adm-0001',
      target: 'etu-0107',
      occurredAt: expect.any(String),
      requestId: 'req-audit-0001',
    });
    expect(response.body.items[0].id).toMatch(/^audit-\d{4}$/);
    expect(response.body.items[0].changes['role']).toEqual({ from: null, to: 'student' });
    expect(JSON.stringify(response.body)).not.toContain(created.body.temporaryPassword);
    expect(JSON.stringify(store.events)).not.toContain(created.body.temporaryPassword);
    expect(JSON.stringify(store.events)).not.toMatch(/password|temporaryPassword|secret|token/i);
  });

  it('modification, désactivation, réactivation : une entrée chacune, plus récent d’abord', async () => {
    await request(server())
      .patch('/api/v1/identity/accounts/etu-0083')
      .set(ADMIN)
      .send({ lastName: 'Ouali-Benali' });
    await request(server())
      .patch('/api/v1/identity/accounts/etu-0083')
      .set(ADMIN)
      .send({ enabled: false });
    await request(server())
      .patch('/api/v1/identity/accounts/etu-0083')
      .set(ADMIN)
      .send({ enabled: true });

    const response = await listAudit('?target=etu-0083');
    expect(response.body.total).toBe(3);
    expect(response.body.items.map((e: { action: string }) => e.action)).toEqual([
      'account.reactivated',
      'account.deactivated',
      'account.updated',
    ]);
    expect(response.body.items[2].changes).toEqual({
      lastName: { from: 'Ouali', to: 'Ouali-Benali' },
    });
  });

  it('filtre par acteur, action et bornes de dates incluses', async () => {
    await request(server())
      .patch('/api/v1/identity/accounts/etu-0083')
      .set(ADMIN)
      .send({ enabled: false });
    await request(server())
      .patch('/api/v1/identity/accounts/etu-0001')
      .set(ADMIN)
      .send({ enabled: false });

    expect((await listAudit('?actor=adm-0001')).body.total).toBe(2);
    expect((await listAudit('?actor=ens-0009')).body.total).toBe(0);
    expect((await listAudit('?action=account.deactivated')).body.total).toBe(2);
    expect((await listAudit('?action=account.created')).body.total).toBe(0);
    expect((await listAudit('?from=2999-01-01T00:00:00.000Z')).body.total).toBe(0);
    expect((await listAudit('?to=1970-01-01T00:00:00.000Z')).body.total).toBe(0);
    expect(
      (await listAudit('?from=2020-01-01T00:00:00.000Z&to=2999-01-01T00:00:00.000Z')).body.total,
    ).toBe(2);
  });

  it('pagine les résultats', async () => {
    for (const personId of ['etu-0083', 'etu-0001', 'ens-0010'] as const) {
      await request(server())
        .patch(`/api/v1/identity/accounts/${personId}`)
        .set(ADMIN)
        .send({ enabled: false });
    }
    const page1 = await listAudit('?page=1&pageSize=2');
    expect(page1.body).toMatchObject({ page: 1, pageSize: 2, total: 3 });
    expect(page1.body.items).toHaveLength(2);
    const page2 = await listAudit('?page=2&pageSize=2');
    expect(page2.body.items).toHaveLength(1);
    const ids = [...page1.body.items, ...page2.body.items].map((e: { id: string }) => e.id);
    expect(new Set(ids).size).toBe(3);
  });

  it('aucune entrée pour une opération sans effet ou refusée', async () => {
    // Sans changement : 200 mais aucun diff.
    const noop = await request(server())
      .patch('/api/v1/identity/accounts/etu-0083')
      .set(ADMIN)
      .send({ firstName: 'Karim' });
    expect(noop.status).toBe(200);
    // Refusée (422) : adresse hors @estin.dz.
    const refused = await request(server())
      .patch('/api/v1/identity/accounts/etu-0083')
      .set(ADMIN)
      .send({ email: 'karim@gmail.com' });
    expect(refused.status).toBe(422);
    // Refusée (409) : auto-désactivation.
    const conflict = await request(server())
      .patch('/api/v1/identity/accounts/adm-0001')
      .set(ADMIN)
      .send({ enabled: false });
    expect(conflict.status).toBe(409);
    // Refusée (403) : non-administrateur.
    const forbidden = await request(server())
      .patch('/api/v1/identity/accounts/etu-0033')
      .set(auth('ens-0010'))
      .send({ enabled: false });
    expect(forbidden.status).toBe(403);

    expect((await listAudit()).body).toMatchObject({ total: 0, items: [] });
    expect(store.events).toEqual([]);
  });

  it('refuse des paramètres invalides (422)', async () => {
    const invalid = [
      '?action=account.deleted',
      '?actor=pas-un-identifiant',
      '?target=etu-83',
      '?from=pas-une-date',
      '?from=2030-01-01T00:00:00.000Z&to=2020-01-01T00:00:00.000Z',
      '?page=0',
      '?pageSize=0',
      '?pageSize=101',
      '?inconnu=1',
    ];
    for (const query of invalid) {
      const response = await listAudit(query);
      expect(response.status, query).toBe(422);
      expect(response.body.code, query).toBe('VALIDATION_FAILED');
    }
  });
});

describe('sans magasin branché', () => {
  let bareApp: INestApplication;

  beforeAll(async () => {
    const bareDirectory = seed();
    const moduleRef = await Test.createTestingModule({
      imports: [
        IdentityAuthModule.forRoot(tokens.moduleOptions),
        IdentityAccountsModule.forRoot({
          directory: {
            list: (q) => bareDirectory.list(q),
            findByPersonId: (id) => bareDirectory.findByPersonId(id),
            findByEmail: (e) => bareDirectory.findByEmail(e),
            create: (a) => bareDirectory.create(a),
            update: (id, c) => bareDirectory.update(id, c),
            endSessions: (id) => bareDirectory.endSessions(id),
          },
          audit: { record: async () => undefined },
        }),
      ],
    }).compile();
    bareApp = configureApp(moduleRef.createNestApplication({ logger: false }));
    await bareApp.init();
  });

  afterAll(async () => {
    await bareApp.close();
  });

  it('répond 503 plutôt qu’une page vide mensongère', async () => {
    const response = await request(bareApp.getHttpServer())
      .get('/api/v1/identity/audit-events')
      .set(ADMIN);
    expect(response.status).toBe(503);
    expect(response.body).toMatchObject({
      code: 'SERVICE_UNAVAILABLE',
      detail: { dependency: 'audit' },
    });
  });
});
