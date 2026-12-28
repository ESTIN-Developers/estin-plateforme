import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthenticatedUser } from '@estin/identity-core';
import { isAllowedByRoles, forbiddenResponse } from '../role-rules';
import { AccountsApiError, createAccountsApi, type AccountView } from './accounts-api';

vi.mock('../next', () => ({
  getAccessToken: vi.fn(async () => 'jeton-admin'),
  requireUser: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  redirect: vi.fn((to: string) => {
    throw new Error(`redirect:${to}`);
  }),
  notFound: vi.fn(() => {
    throw new Error('notFound');
  }),
}));

const {
  createAccountAction,
  setAccountEnabledAction,
  updateAccountAction,
  updateAccountRolesAction,
} = await import('./actions');
const { AccountsPage, EditAccountPage, NewAccountPage } = await import('./pages');
const nextModule = await import('../next');

const admin: AuthenticatedUser = {
  personId: 'adm-0001',
  roles: ['administration'],
  departmentId: null,
  username: 'adm-0001',
  name: 'Sofiane Test-Scolarite',
  email: 'adm-0001@estin.dz',
};
const student: AuthenticatedUser = { ...admin, personId: 'etu-0083', roles: ['student'] };

const karim: AccountView = {
  personId: 'etu-0083',
  firstName: 'Karim',
  lastName: 'Ouali',
  email: 'etu-0083@estin.dz',
  role: 'student',
  roles: ['student'],
  departmentId: 'dep-0002',
  enabled: true,
  passwordChangeRequired: false,
  createdAt: null,
};

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('createAccountsApi', () => {
  it('appelle l’API avec le jeton et les paramètres de recherche', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { items: [], page: 2, pageSize: 20, total: 0 }));
    const api = createAccountsApi({ baseUrl: 'http://api.test/api/v1/', accessToken: 'jeton' });
    await api.list({ q: 'ouali', page: 2 });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('http://api.test/api/v1/identity/accounts?q=ouali&page=2');
    expect(init.headers.Authorization).toBe('Bearer jeton');
  });

  it('remplace les rôles par PUT sur la sous-ressource dédiée', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, { personId: 'etu-0083', roles: ['teacher', 'administration'] }),
    );
    const api = createAccountsApi({ baseUrl: 'http://api.test/api/v1', accessToken: 'jeton' });
    await api.updateRoles('etu-0083', ['teacher', 'administration']);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('http://api.test/api/v1/identity/accounts/etu-0083/roles');
    expect(init.method).toBe('PUT');
    expect(JSON.parse(init.body as string)).toEqual({ roles: ['teacher', 'administration'] });
  });

  it('expose les erreurs par champ (422 et 409)', async () => {
    const api = createAccountsApi({ baseUrl: 'http://api.test', accessToken: 'jeton' });
    fetchMock.mockResolvedValueOnce(
      jsonResponse(422, {
        code: 'VALIDATION_FAILED',
        message: 'La requête contient des champs invalides.',
        detail: {
          fields: [
            {
              path: 'email',
              rule: 'FORMAT',
              message: 'Seules les adresses @estin.dz sont acceptées.',
            },
          ],
        },
      }),
    );
    const invalid = await api.create({} as never).catch((e: unknown) => e);
    expect((invalid as AccountsApiError).fieldErrors).toEqual({
      email: 'Seules les adresses @estin.dz sont acceptées.',
    });
    fetchMock.mockResolvedValueOnce(
      jsonResponse(409, {
        code: 'RESOURCE_CONFLICT',
        message: 'Cette adresse est déjà utilisée par un autre compte.',
        detail: { field: 'email' },
      }),
    );
    const conflict = await api.update('etu-0083', { email: 'x@estin.dz' }).catch((e: unknown) => e);
    expect((conflict as AccountsApiError).fieldErrors).toEqual({
      email: 'Cette adresse est déjà utilisée par un autre compte.',
    });
  });
});

describe('actions serveur', () => {
  it('création : renvoie le mot de passe provisoire une fois', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(201, {
        account: { ...karim, personId: 'etu-0107' },
        temporaryPassword: 'Abc-def-2345-ghj',
      }),
    );
    const state = await createAccountAction(
      { status: 'idle' },
      form({
        personId: 'etu-0107',
        firstName: 'Lyna',
        lastName: 'Aït Ahmed',
        email: 'etu-0107@estin.dz',
        role: 'student',
        departmentId: '',
      }),
    );
    expect(state).toMatchObject({ status: 'success', temporaryPassword: 'Abc-def-2345-ghj' });
    const body = JSON.parse(fetchMock.mock.calls[0]![1].body as string);
    expect(body).toEqual({
      personId: 'etu-0107',
      firstName: 'Lyna',
      lastName: 'Aït Ahmed',
      email: 'etu-0107@estin.dz',
      role: 'student',
      departmentId: null,
    });
  });

  it('création refusée : erreurs par champ et valeurs réaffichées', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(422, {
        code: 'VALIDATION_FAILED',
        message: 'x',
        detail: {
          fields: [
            {
              path: 'email',
              rule: 'FORMAT',
              message: 'Seules les adresses @estin.dz sont acceptées.',
            },
          ],
        },
      }),
    );
    const state = await createAccountAction({ status: 'idle' }, form({ email: 'a@gmail.com' }));
    expect(state).toMatchObject({
      status: 'error',
      fieldErrors: { email: 'Seules les adresses @estin.dz sont acceptées.' },
      values: { email: 'a@gmail.com' },
    });
  });

  it('désactivation de son propre compte : message de l’API', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(409, {
        code: 'IDENTITY_ACCOUNT_SELF_DEACTIVATION',
        message: 'Vous ne pouvez pas désactiver votre propre compte.',
      }),
    );
    const state = await setAccountEnabledAction(
      { status: 'idle' },
      form({ personId: 'adm-0001', enabled: 'false' }),
    );
    expect(state).toEqual({
      status: 'error',
      message: 'Vous ne pouvez pas désactiver votre propre compte.',
    });
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body as string)).toEqual({ enabled: false });
  });

  it('non administrateur (403) : message d’accès refusé', async () => {
    fetchMock.mockResolvedValue(jsonResponse(403, { code: 'AUTH_FORBIDDEN', message: 'x' }));
    const state = await updateAccountAction(
      { status: 'idle' },
      form({ personId: 'etu-0083', lastName: 'X' }),
    );
    expect(state.message).toBe("Vous n'avez pas les droits nécessaires pour gérer les comptes.");
  });

  it('rôles : envoie les cases cochées et affiche la nouvelle liste', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, { personId: 'etu-0083', roles: ['teacher', 'department-head'] }),
    );
    const data = form({ personId: 'etu-0083', roles: 'teacher' });
    data.append('roles', 'department-head');
    data.append('roles', 'inconnu');
    const state = await updateAccountRolesAction({ status: 'idle' }, data);
    expect(state).toEqual({
      status: 'success',
      message: 'Rôles enregistrés. Les sessions du compte ont été fermées.',
      roles: ['teacher', 'department-head'],
    });
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body as string)).toEqual({
      roles: ['teacher', 'department-head'],
    });
  });

  it('rôles : affiche le refus du dernier administrateur (409)', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(409, {
        code: 'IDENTITY_LAST_ADMIN',
        message: 'Impossible de retirer le rôle du dernier administrateur actif.',
      }),
    );
    const state = await updateAccountRolesAction(
      { status: 'idle' },
      form({ personId: 'adm-0001', roles: 'teacher' }),
    );
    expect(state).toEqual({
      status: 'error',
      message: 'Impossible de retirer le rôle du dernier administrateur actif.',
    });
  });

  it('session expirée : retour à la connexion', async () => {
    fetchMock.mockResolvedValue(jsonResponse(401, { code: 'AUTH_TOKEN_EXPIRED', message: 'x' }));
    await expect(
      updateAccountAction({ status: 'idle' }, form({ personId: 'etu-0083', lastName: 'X' })),
    ).rejects.toThrow('redirect:/connexion?erreur=session-ended');
    vi.mocked(nextModule.getAccessToken).mockResolvedValueOnce(undefined);
    await expect(createAccountAction({ status: 'idle' }, form({}))).rejects.toThrow(
      'redirect:/connexion',
    );
  });
});

describe('pages', () => {
  const api = (overrides: Partial<ReturnType<typeof createAccountsApi>>) =>
    ({
      ...createAccountsApi({ baseUrl: 'http://x', accessToken: 'y' }),
      ...overrides,
    }) as ReturnType<typeof createAccountsApi>;

  it('liste : tableau, recherche conservée, pagination', async () => {
    const html = renderToStaticMarkup(
      await AccountsPage({
        searchParams: { q: 'ouali', page: '2' },
        deps: {
          user: admin,
          api: api({ list: async () => ({ items: [karim], page: 2, pageSize: 20, total: 41 }) }),
        },
      }),
    );
    expect(html).toContain('41 comptes');
    expect(html).toContain('href="/administration/comptes/etu-0083"');
    expect(html).toContain('value="ouali"');
    expect(html).toContain('Page 2 sur 3');
    expect(html).toContain('href="/administration/comptes?q=ouali"'); // page précédente
    expect(html).toContain('href="/administration/comptes?q=ouali&amp;page=3"');
  });

  it('liste refusée par l’API : accès refusé', async () => {
    const html = renderToStaticMarkup(
      await AccountsPage({
        searchParams: {},
        deps: {
          user: student,
          api: api({
            list: async () => {
              throw new AccountsApiError(403, 'AUTH_FORBIDDEN', 'x');
            },
          }),
        },
      }),
    );
    expect(html).toContain('Accès refusé');
    expect(html).not.toContain('<table');
  });

  it('création : formulaire complet', async () => {
    const html = renderToStaticMarkup(
      await NewAccountPage({ deps: { user: admin, api: api({}) } }),
    );
    for (const field of ['personId', 'firstName', 'lastName', 'email', 'role', 'departmentId']) {
      expect(html).toContain(`name="${field}"`);
    }
    expect(html).toContain('Administration');
  });

  it('modification : pas de désactivation de son propre compte', async () => {
    const self = {
      ...karim,
      personId: 'adm-0001',
      role: 'administration' as const,
      roles: ['administration' as const],
    };
    const html = renderToStaticMarkup(
      await EditAccountPage({
        personId: 'adm-0001',
        deps: { user: admin, api: api({ get: async () => self }) },
      }),
    );
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Désactiver le compte/);
    expect(html).toContain('Vous ne pouvez pas désactiver votre propre compte.');

    const other = renderToStaticMarkup(
      await EditAccountPage({
        personId: 'etu-0083',
        deps: { user: admin, api: api({ get: async () => karim }) },
      }),
    );
    expect(other).not.toMatch(/<button[^>]*disabled=""[^>]*>Désactiver/);
    expect(other).toContain('value="etu-0083@estin.dz"');
    expect(other).toContain('Rôles et permissions');
    for (const role of ['student', 'teacher', 'administration', 'department-head']) {
      expect(other).toContain(`value="${role}"`);
    }
    expect(other).toMatch(/name="roles"[^>]*checked=""[^>]*value="student"/);
    expect(other).not.toContain('name="role"');
  });

  it('compte inconnu : 404', async () => {
    await expect(
      EditAccountPage({
        personId: 'etu-9999',
        deps: {
          user: admin,
          api: api({
            get: async () => {
              throw new AccountsApiError(404, 'RESOURCE_NOT_FOUND', 'x');
            },
          }),
        },
      }),
    ).rejects.toThrow('notFound');
  });
});

describe('règles de rôles du proxy', () => {
  it('réserve /administration/* aux administrateurs', () => {
    expect(isAllowedByRoles('/administration/comptes', admin)).toBe(true);
    expect(isAllowedByRoles('/administration/comptes/etu-0083', student)).toBe(false);
    expect(isAllowedByRoles('/administration', student)).toBe(false);
    expect(isAllowedByRoles('/espace', student)).toBe(true);
  });

  it('répond 403 (page ou JSON)', async () => {
    const page = forbiddenResponse(new Request('http://localhost:3000/administration/comptes'), [
      'administration',
    ]);
    expect(page.status).toBe(403);
    expect(await page.text()).toContain('Accès refusé');
    const json = forbiddenResponse(
      new Request('http://localhost:3000/administration/comptes', {
        headers: { accept: 'application/json' },
      }),
      ['administration'],
    );
    expect(await json.json()).toMatchObject({
      code: 'AUTH_FORBIDDEN',
      detail: { requiredRoles: ['administration'] },
    });
  });
});
