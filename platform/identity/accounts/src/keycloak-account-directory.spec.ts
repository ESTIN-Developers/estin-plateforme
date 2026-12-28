import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  AccountConflictError,
  AccountNotFoundError,
  DirectoryUnavailableError,
} from './account-directory.js';
import { KeycloakAccountDirectory } from './keycloak-account-directory.js';
import { resolveKeycloakDirectoryOptions } from './options.js';

/**
 * Faux Keycloak limité aux routes d'administration utilisées par l'annuaire. Reproduit les
 * comportements dont dépend le code : 409 sur doublon, PUT qui remplace les attributs,
 * rôles de client, compte de service sans person_id.
 */
interface FakeUser {
  id: string;
  username: string;
  email?: string;
  firstName?: string;
  lastName?: string;
  enabled: boolean;
  emailVerified?: boolean;
  createdTimestamp: number;
  requiredActions: string[];
  attributes: Record<string, string[]>;
  credentials?: { type: string; value: string; temporary: boolean }[];
}

const ROLES = ['student', 'teacher', 'administration', 'department-head'].map((name) => ({
  id: `role-${name}`,
  name,
}));
const API_CLIENT = { id: 'uuid-estin-api', clientId: 'estin-api' };
const SECRET = 'secret-de-test';

let server: Server;
let baseUrl: string;
let users: Map<string, FakeUser>;
let roleMappings: Map<string, Set<string>>;
let loggedOut: string[];
let tokenRequests: number;
let expireTokensNow = false;

function seedUser(user: Partial<FakeUser> & { username: string }, roles: string[] = []) {
  const full: FakeUser = {
    id: randomUUID(),
    enabled: true,
    createdTimestamp: Date.UTC(2026, 8, 1),
    requiredActions: [],
    attributes: {},
    ...user,
  };
  users.set(full.id, full);
  roleMappings.set(full.id, new Set(roles));
  return full;
}

async function body(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const text = Buffer.concat(chunks).toString('utf8');
  if (req.headers['content-type']?.includes('application/x-www-form-urlencoded')) {
    return Object.fromEntries(new URLSearchParams(text));
  }
  return text ? JSON.parse(text) : undefined;
}

beforeAll(async () => {
  server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://kc');
    const send = (status: number, payload?: unknown, headers: Record<string, string> = {}) => {
      res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
      res.end(payload === undefined ? '' : JSON.stringify(payload));
    };
    if (url.pathname === '/realms/estin/protocol/openid-connect/token') {
      tokenRequests += 1;
      const form = (await body(req)) as Record<string, string>;
      if (form['client_id'] !== 'estin-identity-admin' || form['client_secret'] !== SECRET) {
        return send(401, { error: 'unauthorized_client' });
      }
      return send(200, { access_token: `jeton-${tokenRequests}`, expires_in: 300 });
    }
    const auth = req.headers.authorization ?? '';
    if (
      !auth.startsWith('Bearer jeton-') ||
      (expireTokensNow && auth !== `Bearer jeton-${tokenRequests}`)
    ) {
      return send(401);
    }
    const path = url.pathname.replace('/admin/realms/estin', '');
    const list = [...users.values()];
    let match: RegExpExecArray | null;

    if (req.method === 'GET' && path === '/clients') {
      return send(200, url.searchParams.get('clientId') === 'estin-api' ? [API_CLIENT] : []);
    }
    if (
      req.method === 'GET' &&
      (match = /^\/clients\/uuid-estin-api\/roles\/([^/]+)\/users$/.exec(path))
    ) {
      const roleName = decodeURIComponent(match![1]!);
      if (!ROLES.some((r) => r.name === roleName)) return send(404);
      const matching = list
        .filter((u) => roleMappings.get(u.id)?.has(roleName))
        .map(({ credentials: _c, ...u }) => u);
      const first = Number(url.searchParams.get('first') ?? 0);
      const max = Number(url.searchParams.get('max') ?? 100);
      return send(200, matching.slice(first, first + max));
    }
    if ((match = /^\/clients\/uuid-estin-api\/roles\/([^/]+)$/.exec(path))) {
      const role = ROLES.find((r) => r.name === decodeURIComponent(match![1]!));
      return role ? send(200, role) : send(404);
    }
    if (req.method === 'GET' && path === '/users/count') {
      const search = url.searchParams.get('search')?.toLowerCase();
      return send(
        200,
        list.filter(
          (u) =>
            !search ||
            JSON.stringify([u.username, u.email, u.firstName, u.lastName])
              .toLowerCase()
              .includes(search),
        ).length,
      );
    }
    if (req.method === 'GET' && path === '/users') {
      const q = url.searchParams.get('q');
      const email = url.searchParams.get('email');
      const search = url.searchParams.get('search')?.toLowerCase();
      let result = list;
      if (q) {
        const [key, value] = q.split(':');
        result = result.filter((u) => u.attributes[key!]?.includes(value!));
      }
      if (email) result = result.filter((u) => u.email === email.toLowerCase());
      if (search) {
        result = result.filter((u) =>
          JSON.stringify([u.username, u.email, u.firstName, u.lastName])
            .toLowerCase()
            .includes(search),
        );
      }
      const first = Number(url.searchParams.get('first') ?? 0);
      const max = Number(url.searchParams.get('max') ?? 100);
      return send(
        200,
        result.slice(first, first + max).map(({ credentials: _c, ...u }) => u),
      );
    }
    if (req.method === 'POST' && path === '/users') {
      const rep = (await body(req)) as FakeUser;
      if (list.some((u) => u.username === rep.username))
        return send(409, { errorMessage: 'User exists with same username' });
      if (list.some((u) => u.email === rep.email))
        return send(409, { errorMessage: 'User exists with same email' });
      const created = seedUser({ ...rep, createdTimestamp: Date.now() });
      return send(201, undefined, { Location: `http://kc/admin/realms/estin/users/${created.id}` });
    }
    if ((match = /^\/users\/([^/]+)$/.exec(path)) && req.method === 'PUT') {
      const user = users.get(match[1]!);
      if (!user) return send(404);
      const rep = (await body(req)) as FakeUser;
      if (rep.email && list.some((u) => u.id !== user.id && u.email === rep.email)) {
        return send(409, { errorMessage: 'User exists with same email' });
      }
      // Comme Keycloak : les attributs sont remplacés par ceux de la requête.
      users.set(user.id, { ...user, ...rep, attributes: rep.attributes ?? {} });
      return send(204);
    }
    if ((match = /^\/users\/([^/]+)\/logout$/.exec(path)) && req.method === 'POST') {
      loggedOut.push(match[1]!);
      return send(204);
    }
    if ((match = /^\/users\/([^/]+)\/role-mappings\/clients\/uuid-estin-api$/.exec(path))) {
      const mapped = roleMappings.get(match[1]!);
      if (!mapped) return send(404);
      if (req.method === 'GET')
        return send(
          200,
          ROLES.filter((r) => mapped.has(r.name)),
        );
      const roles = (await body(req)) as { name: string }[];
      for (const role of roles) {
        if (req.method === 'POST') mapped.add(role.name);
        if (req.method === 'DELETE') mapped.delete(role.name);
      }
      return send(204);
    }
    return send(404);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

let directory: KeycloakAccountDirectory;

beforeEach(() => {
  users = new Map();
  roleMappings = new Map();
  loggedOut = [];
  tokenRequests = 0;
  expireTokensNow = false;
  seedUser({ username: 'service-account-estin-identity-admin' }); // compte de service, sans person_id
  seedUser(
    {
      username: 'ens-0009',
      email: 'ens-0009@estin.dz',
      firstName: 'Idir',
      lastName: 'Saidi',
      attributes: { person_id: ['ens-0009'], department_id: ['dep-0002'] },
    },
    ['teacher', 'department-head'],
  );
  seedUser(
    {
      username: 'etu-0083',
      email: 'etu-0083@estin.dz',
      firstName: 'Karim',
      lastName: 'Ouali',
      attributes: { person_id: ['etu-0083'], department_id: ['dep-0002'] },
    },
    ['student'],
  );
  directory = new KeycloakAccountDirectory({
    baseUrl,
    realm: 'estin',
    clientId: 'estin-identity-admin',
    clientSecret: SECRET,
    rolesClientId: 'estin-api',
  });
});

describe('KeycloakAccountDirectory', () => {
  it('lit un compte avec ses rôles, son département et son état', async () => {
    expect(await directory.findByPersonId('ens-0009')).toEqual({
      personId: 'ens-0009',
      firstName: 'Idir',
      lastName: 'Saidi',
      email: 'ens-0009@estin.dz',
      role: 'teacher',
      roles: ['teacher', 'department-head'],
      departmentId: 'dep-0002',
      enabled: true,
      passwordChangeRequired: false,
      createdAt: '2026-09-01T00:00:00.000Z',
    });
    expect(await directory.findByPersonId('etu-9999')).toBeUndefined();
    expect((await directory.findByEmail('ETU-0083@estin.dz'))?.personId).toBe('etu-0083');
  });

  it('liste et cherche sans montrer le compte de service', async () => {
    const all = await directory.list({ search: '', offset: 0, limit: 10 });
    expect(all.items.map((a) => a.personId)).toEqual(['ens-0009', 'etu-0083']);
    expect(all.total).toBe(2);
    const found = await directory.list({ search: 'karim', offset: 0, limit: 10 });
    expect(found).toMatchObject({ total: 1, items: [{ personId: 'etu-0083' }] });
  });

  it('crée un compte avec mot de passe provisoire, action « changer le mot de passe » et rôle', async () => {
    const account = await directory.create({
      personId: 'etu-0107',
      firstName: 'Lyna',
      lastName: 'Aït Ahmed',
      email: 'etu-0107@estin.dz',
      role: 'student',
      departmentId: 'dep-0001',
      temporaryPassword: 'Provisoire-2026!',
    });
    expect(account).toMatchObject({
      personId: 'etu-0107',
      role: 'student',
      roles: ['student'],
      passwordChangeRequired: true,
      enabled: true,
    });
    const stored = [...users.values()].find((u) => u.username === 'etu-0107');
    expect(stored?.credentials).toEqual([
      { type: 'password', value: 'Provisoire-2026!', temporary: true },
    ]);
    expect(stored?.requiredActions).toEqual(['UPDATE_PASSWORD']);
    expect(stored?.attributes).toEqual({ person_id: ['etu-0107'], department_id: ['dep-0001'] });
  });

  it('traduit un doublon Keycloak (409) en conflit sur le bon champ', async () => {
    const base = {
      firstName: 'A',
      lastName: 'B',
      role: 'student' as const,
      departmentId: null,
      temporaryPassword: 'x',
    };
    await expect(
      directory.create({ ...base, personId: 'etu-0083', email: 'autre@estin.dz' }),
    ).rejects.toEqual(new AccountConflictError('personId'));
    await expect(
      directory.create({ ...base, personId: 'etu-0200', email: 'etu-0083@estin.dz' }),
    ).rejects.toEqual(new AccountConflictError('email'));
    await expect(
      directory.update('ens-0009', { email: 'etu-0083@estin.dz' }),
    ).rejects.toBeInstanceOf(AccountConflictError);
  });

  it('modifie sans perdre les attributs person_id et department_id', async () => {
    const account = await directory.update('etu-0083', {
      lastName: 'Ouali-Benali',
      email: 'karim.ouali@estin.dz',
      enabled: false,
    });
    expect(account).toMatchObject({
      personId: 'etu-0083',
      lastName: 'Ouali-Benali',
      email: 'karim.ouali@estin.dz',
      enabled: false,
      departmentId: 'dep-0002',
    });
  });

  it('remplace le rôle principal et conserve department-head + teacher', async () => {
    const account = await directory.update('ens-0009', { role: 'administration' });
    expect(account.roles).toEqual(['teacher', 'administration', 'department-head']);
    expect(account.role).toBe('administration');
  });

  it('remplace l’ensemble des rôles applicatifs et préserve les autres mappings', async () => {
    const user = [...users.values()].find((u) => u.username === 'ens-0009')!;
    roleMappings.get(user.id)!.add('role-metier-hors-plateforme');
    const account = await directory.setRoles('ens-0009', ['student', 'administration']);
    expect(account.roles).toEqual(['student', 'administration']);
    expect(account.role).toBe('administration');
    expect([...roleMappings.get(user.id)!].sort()).toEqual([
      'administration',
      'role-metier-hors-plateforme',
      'student',
    ]);
    await expect(directory.setRoles('etu-9999', [])).rejects.toBeInstanceOf(AccountNotFoundError);
  });

  it('compte les titulaires actifs d’un rôle sans compter le compte de service', async () => {
    expect(await directory.countEnabledAccountsWithRole('department-head')).toBe(1);
    expect(await directory.countEnabledAccountsWithRole('administration')).toBe(0);
    const user = [...users.values()].find((u) => u.username === 'ens-0009')!;
    users.set(user.id, { ...user, enabled: false });
    expect(await directory.countEnabledAccountsWithRole('department-head')).toBe(0);
  });

  it('met fin aux sessions d’un compte', async () => {
    await directory.endSessions('etu-0083');
    const id = [...users.values()].find((u) => u.username === 'etu-0083')?.id;
    expect(loggedOut).toEqual([id]);
    await expect(directory.endSessions('etu-9999')).rejects.toBeInstanceOf(AccountNotFoundError);
  });

  it('réutilise le jeton du compte de service et le renouvelle si Keycloak le refuse', async () => {
    await directory.findByPersonId('etu-0083');
    await directory.findByPersonId('ens-0009');
    expect(tokenRequests).toBe(1);
    expireTokensNow = true;
    tokenRequests += 1; // le jeton en cache n'est plus le dernier émis → 401
    expect((await directory.findByPersonId('etu-0083'))?.personId).toBe('etu-0083');
  });

  it('est indisponible sans secret, avec un mauvais secret ou si Keycloak ne répond pas', async () => {
    const options = {
      baseUrl,
      realm: 'estin',
      clientId: 'estin-identity-admin',
      rolesClientId: 'estin-api',
    };
    await expect(
      new KeycloakAccountDirectory({ ...options, clientSecret: undefined }).findByPersonId(
        'etu-0083',
      ),
    ).rejects.toBeInstanceOf(DirectoryUnavailableError);
    await expect(
      new KeycloakAccountDirectory({ ...options, clientSecret: 'faux' }).findByPersonId('etu-0083'),
    ).rejects.toBeInstanceOf(DirectoryUnavailableError);
    await expect(
      new KeycloakAccountDirectory({
        ...options,
        baseUrl: 'http://127.0.0.1:1',
        clientSecret: SECRET,
        timeoutMs: 500,
      }).findByPersonId('etu-0083'),
    ).rejects.toBeInstanceOf(DirectoryUnavailableError);
  });
});

describe('resolveKeycloakDirectoryOptions', () => {
  it('déduit Keycloak et le realm de l’émetteur', () => {
    expect(
      resolveKeycloakDirectoryOptions({
        IDENTITY_ISSUER_URL: 'https://id.estin.dz/realms/estin',
        IDENTITY_ADMIN_CLIENT_SECRET: 's',
      }),
    ).toEqual({
      baseUrl: 'https://id.estin.dz',
      realm: 'estin',
      clientId: 'estin-identity-admin',
      clientSecret: 's',
      rolesClientId: 'estin-api',
    });
    expect(resolveKeycloakDirectoryOptions({}).clientSecret).toBeUndefined();
  });
});
