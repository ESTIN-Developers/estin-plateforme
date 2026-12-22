import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { resolveIdentityWebConfig } from './config';
import { createIdentityWeb, LOGIN_TRANSACTION_COOKIE, type IdentityWeb } from './identity-web';
import {
  cookieHeaderFrom,
  locationOf,
  startFakeKeycloak,
  type FakeKeycloak,
  type FakeUser,
} from './testing/fake-keycloak';

const BASE = 'http://localhost:3000';
const SECRET = 'secret-de-test-pour-les-cookies-0123456789';

const student: FakeUser = {
  personId: 'etu-0083',
  email: 'etu-0083@estin.dz',
  firstName: 'Karim',
  lastName: 'Ouali',
  roles: ['student'],
  departmentId: 'dep-0002',
};
const disabled: FakeUser = {
  personId: 'tst-0002',
  email: 'tst-0002@estin.dz',
  firstName: 'Compte',
  lastName: 'Desactive',
  roles: ['student'],
  enabled: false,
};

let keycloak: FakeKeycloak;
let identity: IdentityWeb;
let clock = Date.now();

function post(path: string, form: Record<string, string>, headers: Record<string, string> = {}) {
  return new Request(`${BASE}${path}`, {
    method: 'POST',
    body: new URLSearchParams(form),
    headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers },
  });
}

function get(path: string, cookie = '', headers: Record<string, string> = {}) {
  return new Request(path.startsWith('http') ? path : `${BASE}${path}`, {
    headers: { cookie, ...headers },
  });
}

/** Parcours complet : formulaire → Keycloak (faux) → retour. Renvoie l'en-tête Cookie de session. */
async function loginAs(
  user: FakeUser,
  returnTo?: string,
): Promise<{ cookie: string; landing: string }> {
  const start = await identity.login(
    post('/connexion/demarrer', { email: user.email, ...(returnTo ? { retour: returnTo } : {}) }),
  );
  const cookie = cookieHeaderFrom(start);
  const fromKeycloak = await fetch(locationOf(start), { redirect: 'manual' });
  const callback = await identity.callback(get(locationOf(fromKeycloak), cookie));
  return { cookie: cookieHeaderFrom(callback, cookie), landing: locationOf(callback) };
}

beforeAll(async () => {
  keycloak = await startFakeKeycloak([student, disabled]);
});

afterAll(async () => {
  await keycloak.close();
});

beforeEach(() => {
  clock = Date.now();
  identity = createIdentityWeb(
    resolveIdentityWebConfig(
      { issuer: keycloak.issuer, baseUrl: BASE, sessionSecret: SECRET, keys: keycloak.keys },
      {},
    ),
    { now: () => clock },
  );
});

describe('connexion (A1-01)', () => {
  it('refuse côté serveur une adresse hors @estin.dz, sans contacter Keycloak', async () => {
    const response = await identity.login(
      post('/connexion/demarrer', { email: 'karim@gmail.com' }),
    );
    expect(response.status).toBe(303);
    expect(locationOf(response)).toBe('http://localhost:3000/connexion?erreur=domain');
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it('refuse une adresse vide ou mal formée', async () => {
    expect(locationOf(await identity.login(post('/connexion/demarrer', { email: '' })))).toBe(
      'http://localhost:3000/connexion?erreur=empty',
    );
    expect(
      locationOf(await identity.login(post('/connexion/demarrer', { email: 'etu-0083' }))),
    ).toBe('http://localhost:3000/connexion?erreur=malformed');
  });

  it('redirige une adresse @estin.dz vers Keycloak avec PKCE S256, state, nonce et login_hint', async () => {
    const response = await identity.login(
      post('/connexion/demarrer', { email: ' Etu-0083@ESTIN.dz ' }),
    );
    const target = new URL(locationOf(response));
    expect(target.href.startsWith(`${keycloak.issuer}/protocol/openid-connect/auth`)).toBe(true);
    expect(target.searchParams.get('client_id')).toBe('estin-shell');
    expect(target.searchParams.get('redirect_uri')).toBe(`${BASE}/connexion/retour`);
    expect(target.searchParams.get('code_challenge_method')).toBe('S256');
    expect(target.searchParams.get('login_hint')).toBe('etu-0083@estin.dz');
    expect(target.searchParams.get('state')).toBeTruthy();
    expect(target.searchParams.get('nonce')).toBeTruthy();
    const [transaction] = response.headers.getSetCookie();
    expect(transaction).toMatch(
      new RegExp(`^${LOGIN_TRANSACTION_COOKIE}=.+HttpOnly; SameSite=Lax`),
    );
  });

  it('ouvre une session et ramène sur l’espace personnel avec nom, adresse et rôles', async () => {
    const { cookie, landing } = await loginAs(student);
    expect(landing).toBe('/espace');
    expect(cookie).toMatch(/estin_session\.0=/);
    expect(cookie).not.toMatch(new RegExp(`${LOGIN_TRANSACTION_COOKIE}=`));
    const session = await identity.readSession(cookie);
    expect(session?.user).toEqual({
      personId: 'etu-0083',
      roles: ['student'],
      departmentId: 'dep-0002',
      username: 'etu-0083',
      name: 'Karim Ouali',
      email: 'etu-0083@estin.dz',
    });
  });

  it('respecte la page demandée avant connexion, mais jamais une adresse externe', async () => {
    expect((await loginAs(student, '/stages/offres?page=2')).landing).toBe('/stages/offres?page=2');
    expect((await loginAs(student, '//evil.example/x')).landing).toBe('/espace');
    expect((await loginAs(student, 'https://evil.example')).landing).toBe('/espace');
  });

  it('refuse le retour de Keycloak sans demande de connexion en cours (state absent)', async () => {
    const response = await identity.callback(get('/connexion/retour?code=x&state=y'));
    expect(locationOf(response)).toBe('http://localhost:3000/connexion?erreur=expired');
  });

  it('refuse un state qui ne correspond pas à la demande', async () => {
    const start = await identity.login(post('/connexion/demarrer', { email: student.email }));
    const cookie = cookieHeaderFrom(start);
    const fromKeycloak = new URL(
      locationOf(await fetch(locationOf(start), { redirect: 'manual' })),
    );
    fromKeycloak.searchParams.set('state', 'falsifie');
    const response = await identity.callback(get(fromKeycloak.href, cookie));
    expect(locationOf(response)).toBe('http://localhost:3000/connexion?erreur=refused');
    expect(await identity.readSession(cookieHeaderFrom(response, cookie))).toBeUndefined();
  });

  it('un compte désactivé n’obtient pas de session (Keycloak refuse)', async () => {
    const { cookie, landing } = await loginAs(disabled);
    expect(landing).toBe('http://localhost:3000/connexion?erreur=refused');
    expect(await identity.readSession(cookie)).toBeUndefined();
  });

  it('refuse un cookie de session falsifié', async () => {
    const { cookie } = await loginAs(student);
    const tampered = cookie.replace(/estin_session\.0=([^;]{10})/, 'estin_session.0=AAAAAAAAAA');
    expect(await identity.readSession(tampered)).toBeUndefined();
  });
});

describe('protection des pages et renouvellement', () => {
  it('sans session : redirection vers la connexion pour une page, 401 JSON pour une API', async () => {
    const page = get('/espace?onglet=1');
    const result = await identity.authenticate(page);
    expect(result.status).toBe('anonymous');
    expect(locationOf(identity.unauthenticatedResponse(page, result))).toBe(
      'http://localhost:3000/connexion?retour=%2Fespace%3Fonglet%3D1',
    );

    const api = get('/api/v1/identity/me', '', { accept: 'application/json' });
    const response = identity.unauthenticatedResponse(api, await identity.authenticate(api));
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      code: 'AUTH_TOKEN_MISSING',
      message: 'Vous devez vous connecter pour accéder à cette ressource.',
    });
  });

  it('renouvelle le jeton d’accès arrivé à expiration', async () => {
    const { cookie } = await loginAs(student);
    clock += 10 * 60_000;
    expect(await identity.readSession(cookie)).toBeUndefined();
    const result = await identity.authenticate(get('/espace', cookie));
    expect(result.status).toBe('authenticated');
    if (result.status !== 'authenticated') return;
    expect(result.setCookies.some((c) => c.startsWith('estin_session.0='))).toBe(true);
    expect(await identity.readSession(result.cookieHeader)).toBeDefined();
  });

  it('compte désactivé après connexion : le renouvellement échoue et la session est effacée', async () => {
    const user = { ...student, personId: 'etu-0001', email: 'etu-0001@estin.dz' };
    keycloak.users.set(user.email, user);
    const { cookie } = await loginAs(user);
    user.enabled = false; // désactivation par un administrateur (A1-02)
    clock += 10 * 60_000;
    const result = await identity.authenticate(get('/espace', cookie));
    expect(result).toMatchObject({ status: 'anonymous', reason: 'session-ended' });
    expect(result.setCookies.some((c) => /^estin_session\.0=;.*Max-Age=0/.test(c))).toBe(true);
    expect(locationOf(identity.unauthenticatedResponse(get('/espace', cookie), result))).toBe(
      'http://localhost:3000/connexion?erreur=session-ended', // /espace est la page d'arrivée par défaut
    );
  });
});

describe('déconnexion', () => {
  it('révoque le jeton de rafraîchissement, efface la session et déconnecte de Keycloak', async () => {
    const { cookie } = await loginAs(student);
    const response = await identity.logout(post('/deconnexion', {}, { cookie, origin: BASE }));
    const target = new URL(locationOf(response));
    expect(target.href.startsWith(`${keycloak.issuer}/protocol/openid-connect/logout`)).toBe(true);
    expect(target.searchParams.get('post_logout_redirect_uri')).toBe(`${BASE}/`);
    expect(target.searchParams.get('id_token_hint')).toBeTruthy();
    expect(keycloak.revoked.size).toBeGreaterThan(0);

    const after = cookieHeaderFrom(response, cookie);
    expect(await identity.readSession(after)).toBeUndefined();
    // L'ancien cookie, rejoué, ne permet plus de renouveler la session.
    clock += 10 * 60_000;
    expect(await identity.authenticate(get('/espace', cookie))).toMatchObject({
      status: 'anonymous',
      reason: 'session-ended',
    });
  });

  it('refuse GET et les formulaires d’un autre site', async () => {
    expect((await identity.logout(get('/deconnexion'))).status).toBe(405);
    const { cookie } = await loginAs(student);
    const response = await identity.logout(
      post('/deconnexion', {}, { cookie, origin: 'https://evil.example' }),
    );
    expect(response.status).toBe(403);
  });
});
