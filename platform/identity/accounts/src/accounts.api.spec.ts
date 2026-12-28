import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { IdentityAuthModule } from '@estin/identity-auth';
import { createTestTokenIssuer, type TestAccountId } from '@estin/identity-auth/testing';
import { configureApp } from '@estin/shell-nest';
import { IdentityAccountsModule } from './accounts.module.js';
import type { AccountAuditEvent, AccountAuditSink } from './audit.js';
import { DepartmentUnavailableError, type PersonDepartment } from './department-authority.js';
import { InMemoryAccountDirectory } from './testing/index.js';

class FakeDepartments {
  readonly affiliations = new Map<string, PersonDepartment>([
    ['ens-0009', { departmentId: 'dep-0002', isDepartmentHead: true }],
    ['ens-0010', { departmentId: 'dep-0002', isDepartmentHead: false }],
    ['etu-0001', { departmentId: 'dep-0001', isDepartmentHead: false }],
    ['etu-0083', { departmentId: 'dep-0002', isDepartmentHead: false }],
    ['adm-0001', { departmentId: null, isDepartmentHead: false }],
    ['adm-0002', { departmentId: null, isDepartmentHead: false }],
  ]);
  unavailable = false;
  lastAccessToken: string | undefined;

  async lookup(personId: string, accessToken?: string): Promise<PersonDepartment> {
    this.lastAccessToken = accessToken;
    if (this.unavailable) {
      throw new DepartmentUnavailableError('P2 indisponible');
    }
    return this.affiliations.get(personId) ?? { departmentId: null, isDepartmentHead: false };
  }
}

const tokens = createTestTokenIssuer();
const auth = (id: TestAccountId) => ({ Authorization: `Bearer ${tokens.tokenFor(id)}` });
const ADMIN = auth('adm-0001');

class MemoryAuditSink implements AccountAuditSink {
  readonly events: AccountAuditEvent[] = [];
  async record(event: AccountAuditEvent) {
    this.events.push(event);
  }
}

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
let audit: MemoryAuditSink;
let departments: FakeDepartments;

beforeAll(async () => {
  directory = seed();
  audit = new MemoryAuditSink();
  departments = new FakeDepartments();
  const moduleRef = await Test.createTestingModule({
    imports: [
      IdentityAuthModule.forRoot(tokens.moduleOptions),
      // Délégation : chaque test remplace l'annuaire sans recréer l'application.
      IdentityAccountsModule.forRoot({
        directory: {
          list: (q) => directory.list(q),
          findByPersonId: (id) => directory.findByPersonId(id),
          findByEmail: (e) => directory.findByEmail(e),
          create: (a) => directory.create(a),
          update: (id, c) => directory.update(id, c),
          setRoles: (id, roles) => directory.setRoles(id, roles),
          countEnabledAccountsWithRole: (role) => directory.countEnabledAccountsWithRole(role),
          endSessions: (id) => directory.endSessions(id),
        },
        audit: { record: (event) => audit.record(event) },
        departmentAuthority: {
          lookup: (id, token) => departments.lookup(id, token),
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
  audit = new MemoryAuditSink();
  departments = new FakeDepartments();
});

const server = () => app.getHttpServer();

describe('accès réservé aux administrateurs (A1-02)', () => {
  const routes: [string, string, object?][] = [
    ['get', '/api/v1/identity/accounts'],
    ['get', '/api/v1/identity/accounts/etu-0083'],
    ['post', '/api/v1/identity/accounts', {}],
    ['patch', '/api/v1/identity/accounts/etu-0083', { enabled: false }],
  ];

  it.each(routes)('%s %s sans jeton → 401', async (method, path) => {
    const response = await (
      request(server()) as never as Record<string, (p: string) => request.Test>
    )[method]!(path);
    expect(response.status).toBe(401);
    expect(response.body.code).toBe('AUTH_TOKEN_MISSING');
  });

  it.each(['etu-0083', 'ens-0010', 'ens-0009', 'tst-0001'] as const)(
    '%s (non administrateur) → 403 sur toutes les routes',
    async (who) => {
      for (const [method, path, body] of routes) {
        const call = (request(server()) as never as Record<string, (p: string) => request.Test>)[
          method
        ]!(path).set(auth(who));
        const response = body ? await call.send(body) : await call;
        expect(response.status, `${method} ${path}`).toBe(403);
        expect(response.body).toMatchObject({
          code: 'AUTH_FORBIDDEN',
          detail: { requiredRoles: ['administration'] },
        });
      }
      expect(audit.events).toEqual([]);
    },
  );
});

describe('liste et recherche', () => {
  it('pagine les comptes', async () => {
    const response = await request(server())
      .get('/api/v1/identity/accounts?page=2&pageSize=2')
      .set(ADMIN);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ page: 2, pageSize: 2, total: 5 });
    expect(response.body.items.map((a: { personId: string }) => a.personId)).toEqual([
      'ens-0010',
      'etu-0001',
    ]);
  });

  it('cherche par nom ou par adresse', async () => {
    const byName = await request(server()).get('/api/v1/identity/accounts?q=idir').set(ADMIN);
    expect(byName.body.items.map((a: { personId: string }) => a.personId)).toEqual([
      'ens-0009',
      'etu-0001',
    ]);
    const byEmail = await request(server()).get('/api/v1/identity/accounts?q=etu-0083@').set(ADMIN);
    expect(byEmail.body).toMatchObject({
      total: 1,
      items: [{ personId: 'etu-0083', role: 'student' }],
    });
  });

  it('refuse une pagination invalide (422)', async () => {
    const response = await request(server())
      .get('/api/v1/identity/accounts?pageSize=1000')
      .set(ADMIN);
    expect(response.status).toBe(422);
    expect(response.body.code).toBe('VALIDATION_FAILED');
  });

  it('renvoie 404 pour un compte inconnu', async () => {
    const response = await request(server()).get('/api/v1/identity/accounts/etu-9999').set(ADMIN);
    expect(response.status).toBe(404);
    expect(response.body.code).toBe('RESOURCE_NOT_FOUND');
  });
});

describe('création', () => {
  const body = {
    personId: 'etu-0107',
    firstName: 'Lyna',
    lastName: 'Aït Ahmed',
    email: 'etu-0107@estin.dz',
    role: 'student',
    departmentId: 'dep-0002',
  };

  it('crée le compte avec un mot de passe provisoire à changer, et le journalise', async () => {
    const response = await request(server())
      .post('/api/v1/identity/accounts')
      .set(ADMIN)
      .set('X-Request-Id', 'req-creation-0001')
      .send(body);
    expect(response.status).toBe(201);
    expect(response.body.account).toMatchObject({
      personId: 'etu-0107',
      email: 'etu-0107@estin.dz',
      role: 'student',
      roles: ['student'],
      enabled: true,
      passwordChangeRequired: true,
    });
    expect(response.body.temporaryPassword).toHaveLength(16);
    expect(directory.accounts.get('etu-0107')?.temporaryPassword).toBe(
      response.body.temporaryPassword,
    );

    expect(audit.events).toHaveLength(1);
    const [event] = audit.events;
    expect(event).toMatchObject({
      action: 'account.created',
      actor: 'adm-0001',
      target: 'etu-0107',
      requestId: 'req-creation-0001',
    });
    expect(event?.changes['role']).toEqual({ from: null, to: 'student' });
    expect(JSON.stringify(event)).not.toContain(response.body.temporaryPassword);
  });

  it('refuse une adresse hors @estin.dz (422)', async () => {
    const response = await request(server())
      .post('/api/v1/identity/accounts')
      .set(ADMIN)
      .send({ ...body, email: 'lyna@gmail.com' });
    expect(response.status).toBe(422);
    expect(response.body.detail.fields).toEqual([
      { path: 'email', rule: 'FORMAT', message: 'Seules les adresses @estin.dz sont acceptées.' },
    ]);
    expect(audit.events).toEqual([]);
  });

  it('refuse une adresse ou un identifiant déjà utilisé (409)', async () => {
    const email = await request(server())
      .post('/api/v1/identity/accounts')
      .set(ADMIN)
      .send({ ...body, email: 'etu-0083@estin.dz' });
    expect(email.status).toBe(409);
    expect(email.body).toMatchObject({ code: 'RESOURCE_CONFLICT', detail: { field: 'email' } });
    const id = await request(server())
      .post('/api/v1/identity/accounts')
      .set(ADMIN)
      .send({ ...body, personId: 'etu-0083' });
    expect(id.status).toBe(409);
    expect(id.body.detail).toEqual({ field: 'personId' });
  });
});

describe('modification, désactivation, réactivation', () => {
  it('modifie le nom et le rôle, et journalise avant/après', async () => {
    const response = await request(server())
      .patch('/api/v1/identity/accounts/ens-0010')
      .set(ADMIN)
      .send({ lastName: 'Lounis-Haddad', role: 'administration' });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      lastName: 'Lounis-Haddad',
      role: 'administration',
      roles: ['administration'],
    });
    expect(audit.events).toEqual([
      expect.objectContaining({
        action: 'account.updated',
        actor: 'adm-0001',
        target: 'ens-0010',
        changes: {
          lastName: { from: 'Lounis', to: 'Lounis-Haddad' },
          role: { from: 'teacher', to: 'administration' },
        },
      }),
    ]);
  });

  it('conserve department-head et teacher lors d’un changement de rôle principal', async () => {
    const response = await request(server())
      .patch('/api/v1/identity/accounts/ens-0009')
      .set(ADMIN)
      .send({ role: 'administration' });
    expect(response.status).toBe(200);
    expect(response.body.roles).toEqual(['teacher', 'administration', 'department-head']);
  });

  it('garde l’adresse @estin.dz et unique', async () => {
    const domain = await request(server())
      .patch('/api/v1/identity/accounts/etu-0083')
      .set(ADMIN)
      .send({ email: 'karim@estin.test' });
    expect(domain.status).toBe(422);
    const taken = await request(server())
      .patch('/api/v1/identity/accounts/etu-0083')
      .set(ADMIN)
      .send({ email: 'etu-0001@estin.dz' });
    expect(taken.status).toBe(409);
    const ok = await request(server())
      .patch('/api/v1/identity/accounts/etu-0083')
      .set(ADMIN)
      .send({ email: 'karim.ouali@estin.dz' });
    expect(ok.status).toBe(200);
    expect(ok.body.email).toBe('karim.ouali@estin.dz');
  });

  it('désactive (sessions coupées) puis réactive, sans suppression', async () => {
    const off = await request(server())
      .patch('/api/v1/identity/accounts/etu-0083')
      .set(ADMIN)
      .send({ enabled: false });
    expect(off.status).toBe(200);
    expect(off.body.enabled).toBe(false);
    expect(directory.accounts.get('etu-0083')?.sessionsEnded).toBe(1);

    const on = await request(server())
      .patch('/api/v1/identity/accounts/etu-0083')
      .set(ADMIN)
      .send({ enabled: true });
    expect(on.body.enabled).toBe(true);
    expect(audit.events.map((e) => e.action)).toEqual([
      'account.deactivated',
      'account.reactivated',
    ]);

    const remove = await request(server()).delete('/api/v1/identity/accounts/etu-0083').set(ADMIN);
    expect(remove.status).toBe(404);
    expect(directory.accounts.has('etu-0083')).toBe(true);
  });

  it('un administrateur ne peut ni se désactiver ni se retirer le rôle (409)', async () => {
    const off = await request(server())
      .patch('/api/v1/identity/accounts/adm-0001')
      .set(ADMIN)
      .send({ enabled: false });
    expect(off.status).toBe(409);
    expect(off.body).toEqual({
      code: 'IDENTITY_ACCOUNT_SELF_DEACTIVATION',
      message: 'Vous ne pouvez pas désactiver votre propre compte.',
    });
    const demote = await request(server())
      .patch('/api/v1/identity/accounts/adm-0001')
      .set(ADMIN)
      .send({ role: 'teacher' });
    expect(demote.status).toBe(409);
    expect(demote.body.code).toBe('IDENTITY_ACCOUNT_SELF_DEMOTION');
    expect(directory.accounts.get('adm-0001')?.enabled).toBe(true);
    expect(audit.events).toEqual([]);
  });

  it('ne journalise rien si rien ne change', async () => {
    const response = await request(server())
      .patch('/api/v1/identity/accounts/etu-0083')
      .set(ADMIN)
      .send({ firstName: 'Karim' });
    expect(response.status).toBe(200);
    expect(audit.events).toEqual([]);
  });

  it('répond 503 si Keycloak est indisponible, sans rien révéler', async () => {
    const { DirectoryUnavailableError } = await import('./account-directory.js');
    directory.list = async () => {
      throw new DirectoryUnavailableError('secret interne');
    };
    const response = await request(server()).get('/api/v1/identity/accounts').set(ADMIN);
    expect(response.status).toBe(503);
    expect(response.body).toMatchObject({
      code: 'SERVICE_UNAVAILABLE',
      detail: { dependency: 'keycloak' },
    });
    expect(JSON.stringify(response.body)).not.toContain('secret interne');
  });
});

describe('catalogue et attribution des rôles (A1-03)', () => {
  it('publie le catalogue en lecture seule aux administrateurs seulement', async () => {
    const ok = await request(server()).get('/api/v1/identity/roles').set(ADMIN);
    expect(ok.status).toBe(200);
    expect(ok.body.roles.map((r: { code: string }) => r.code)).toEqual([
      'student',
      'teacher',
      'administration',
      'department-head',
    ]);
    expect(ok.body.roles[2]).toMatchObject({
      code: 'administration',
      label: 'Administration',
      permissions: expect.arrayContaining([
        { code: 'identity:role-assignments:write', scope: 'all' },
      ]),
    });
    for (const who of ['etu-0083', 'ens-0010', 'ens-0009', 'tst-0001'] as const) {
      const denied = await request(server()).get('/api/v1/identity/roles').set(auth(who));
      expect(denied.status).toBe(403);
    }
    const anonymous = await request(server()).get('/api/v1/identity/roles');
    expect(anonymous.status).toBe(401);
    const write = await request(server())
      .post('/api/v1/identity/roles')
      .set(ADMIN)
      .send({ roles: [] });
    expect(write.status).toBe(404);
  });

  it('lit les rôles : administrateur partout, chef limité à son département', async () => {
    const byAdmin = await request(server())
      .get('/api/v1/identity/accounts/ens-0010/roles')
      .set(ADMIN);
    expect(byAdmin.status).toBe(200);
    expect(byAdmin.body).toEqual({ personId: 'ens-0010', roles: ['teacher'] });

    const byHead = await request(server())
      .get('/api/v1/identity/accounts/etu-0083/roles')
      .set(auth('ens-0009'));
    expect(byHead.status).toBe(200);
    expect(byHead.body).toEqual({ personId: 'etu-0083', roles: ['student'] });
    expect(departments.lastAccessToken).toBeTypeOf('string');

    const otherDepartment = await request(server())
      .get('/api/v1/identity/accounts/etu-0001/roles')
      .set(auth('ens-0009'));
    expect(otherDepartment.status).toBe(403);
    expect(otherDepartment.body.code).toBe('AUTH_FORBIDDEN');
    expect(JSON.stringify(otherDepartment.body)).not.toContain('student');

    for (const who of ['etu-0083', 'ens-0010'] as const) {
      const forbidden = await request(server())
        .get('/api/v1/identity/accounts/etu-0083/roles')
        .set(auth(who));
      expect(forbidden.status).toBe(403);
    }
    const unknown = await request(server())
      .get('/api/v1/identity/accounts/etu-9999/roles')
      .set(ADMIN);
    expect(unknown.status).toBe(404);
  });

  it('remplace les rôles, coupe les sessions et journalise avant/après', async () => {
    const response = await request(server())
      .put('/api/v1/identity/accounts/ens-0010/roles')
      .set(ADMIN)
      .set('X-Request-Id', 'req-roles-0001')
      .send({ roles: ['administration', 'teacher', 'teacher'] });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      personId: 'ens-0010',
      roles: ['teacher', 'administration'],
    });
    expect(directory.accounts.get('ens-0010')?.sessionsEnded).toBe(1);
    expect(audit.events).toEqual([
      expect.objectContaining({
        action: 'account.roles_replaced',
        actor: 'adm-0001',
        target: 'ens-0010',
        changes: { roles: { from: ['teacher'], to: ['teacher', 'administration'] } },
        requestId: 'req-roles-0001',
      }),
    ]);
  });

  it('accepte une liste vide et retire tous les rôles', async () => {
    const response = await request(server())
      .put('/api/v1/identity/accounts/etu-0083/roles')
      .set(ADMIN)
      .send({ roles: [] });
    expect(response.status).toBe(200);
    expect(response.body.roles).toEqual([]);
    expect(directory.accounts.get('etu-0083')?.roles).toEqual([]);
    expect(directory.accounts.get('etu-0083')?.role).toBeNull();
    expect(directory.accounts.get('etu-0083')?.sessionsEnded).toBe(1);
  });

  it('est idempotent : aucune écriture, aucune fin de session, aucun journal', async () => {
    const response = await request(server())
      .put('/api/v1/identity/accounts/etu-0083/roles')
      .set(ADMIN)
      .send({ roles: ['student', 'student'] });
    expect(response.status).toBe(200);
    expect(response.body.roles).toEqual(['student']);
    expect(directory.accounts.get('etu-0083')?.sessionsEnded).toBe(0);
    expect(audit.events).toEqual([]);
  });

  it.each([
    [{ roles: ['admin'] }, 422, 'VALIDATION_FAILED'],
    [{ roles: ['student', 3] }, 422, 'VALIDATION_FAILED'],
    [{ roles: 'student' }, 422, 'VALIDATION_FAILED'],
    [{}, 422, 'VALIDATION_FAILED'],
    [{ roles: ['student'], extra: true }, 422, 'VALIDATION_FAILED'],
    [{ roles: ['department-head'] }, 422, 'IDENTITY_ROLE_COMBINATION_INVALID'],
    [{ roles: ['teacher', 'department-head'] }, 422, 'IDENTITY_HEAD_MISMATCH'],
  ])('refuse %o sans modifier le compte', async (body, status, code) => {
    const response = await request(server())
      .put('/api/v1/identity/accounts/ens-0010/roles')
      .set(ADMIN)
      .send(body);
    expect(response.status).toBe(status);
    expect(response.body.code).toBe(code);
    expect(directory.accounts.get('ens-0010')?.roles).toEqual(['teacher']);
    expect(directory.accounts.get('ens-0010')?.sessionsEnded).toBe(0);
    expect(audit.events).toEqual([]);
  });

  it('attribue chef + enseignant à la personne désignée par P2', async () => {
    departments.affiliations.set('ens-0010', {
      departmentId: 'dep-0002',
      isDepartmentHead: true,
    });
    const response = await request(server())
      .put('/api/v1/identity/accounts/ens-0010/roles')
      .set(ADMIN)
      .send({ roles: ['teacher', 'department-head'] });
    expect(response.status).toBe(200);
    expect(response.body.roles).toEqual(['teacher', 'department-head']);
    expect(directory.accounts.get('ens-0010')?.sessionsEnded).toBe(1);
  });

  it('refuse l’auto-rétrogradation et le dernier administrateur actif (409)', async () => {
    const demote = await request(server())
      .put('/api/v1/identity/accounts/adm-0001/roles')
      .set(ADMIN)
      .send({ roles: ['teacher'] });
    expect(demote.status).toBe(409);
    expect(demote.body.code).toBe('IDENTITY_ACCOUNT_SELF_DEMOTION');
    expect(directory.accounts.get('adm-0001')?.roles).toEqual(['administration']);

    // Le seul administrateur actif du référentiel est la cible, l'appelant n'a pas de compte
    // dans l'annuaire : retirer son rôle laisserait zéro administrateur actif.
    directory = new InMemoryAccountDirectory([
      {
        personId: 'adm-0002',
        firstName: 'Autre',
        lastName: 'Admin',
        roles: ['administration'],
      },
    ]);
    const last = await request(server())
      .put('/api/v1/identity/accounts/adm-0002/roles')
      .set(ADMIN)
      .send({ roles: [] });
    expect(last.status).toBe(409);
    expect(last.body.code).toBe('IDENTITY_LAST_ADMIN');
    expect(directory.accounts.get('adm-0002')?.roles).toEqual(['administration']);
  });

  it('échoue fermé (503) si P2 est indisponible pour vérifier un chef de département', async () => {
    departments.unavailable = true;
    const response = await request(server())
      .put('/api/v1/identity/accounts/ens-0009/roles')
      .set(ADMIN)
      .send({ roles: ['department-head'] });
    // L'invariant chef => enseignant est vérifié avant l'appel à P2.
    expect(response.status).toBe(422);
    const role = await request(server())
      .put('/api/v1/identity/accounts/ens-0010/roles')
      .set(ADMIN)
      .send({ roles: ['teacher', 'department-head'] });
    expect(role.status).toBe(503);
    expect(role.body).toMatchObject({
      code: 'SERVICE_UNAVAILABLE',
      detail: { dependency: 'core-data' },
    });
    expect(JSON.stringify(role.body)).not.toContain('P2 indisponible');
  });

  it('refuse l’écriture aux rôles non administrateurs et sans jeton', async () => {
    for (const who of ['etu-0083', 'ens-0010', 'ens-0009', 'tst-0001'] as const) {
      const response = await request(server())
        .put('/api/v1/identity/accounts/etu-0083/roles')
        .set(auth(who))
        .send({ roles: [] });
      expect(response.status).toBe(403);
    }
    const anonymous = await request(server())
      .put('/api/v1/identity/accounts/etu-0083/roles')
      .send({ roles: [] });
    expect(anonymous.status).toBe(401);
  });

  it('ne laisse pas PATCH role contourner la protection du dernier administrateur', async () => {
    directory = new InMemoryAccountDirectory([
      {
        personId: 'adm-0002',
        firstName: 'Autre',
        lastName: 'Admin',
        roles: ['administration'],
      },
    ]);
    const response = await request(server())
      .patch('/api/v1/identity/accounts/adm-0002')
      .set(ADMIN)
      .send({ role: 'teacher' });
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('IDENTITY_LAST_ADMIN');
    expect(directory.accounts.get('adm-0002')?.roles).toEqual(['administration']);
  });
});
