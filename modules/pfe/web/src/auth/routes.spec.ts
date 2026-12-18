import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as callback } from '../app/auth/callback/route';
import { GET as login } from '../app/auth/login/route';
import { POST as logout } from '../app/auth/logout/route';
import { readSession } from './session';
import { TEST_SECRET, cookieJar, sessionCookieHeader, setCookies } from '../testing/requests';
import { TEST_KEY, fakeJwt, testSession, tokenResponse } from '../testing/tokens';

const INTERNAL = 'http://keycloak.test/realms/estin';

beforeEach(() => {
  vi.stubEnv('PFE_WEB_SESSION_SECRET', TEST_SECRET);
  vi.stubEnv('IDENTITY_INTERNAL_URL', INTERNAL);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** `/auth/login` puis retour de Keycloak sur `/auth/callback` avec le cookie posé. */
async function loginRoundTrip(appUrl: string) {
  const started = login(new NextRequest(`${appUrl}/auth/login?returnTo=%2Fpfe%2Favis`));
  const location = new URL(started.headers.get('location') ?? '');
  const [loginCookie] = [...setCookies(started)];
  const nonce = location.searchParams.get('nonce');
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      tokenResponse({
        id_token: fakeJwt({
          nonce,
          aud: 'estin-shell',
          azp: 'estin-shell',
          exp: Math.floor(Date.now() / 1000) + 300,
        }),
      }),
    ),
  );
  const [name = '', line = ''] = loginCookie ?? [];
  const value = line.slice(name.length + 1).split(';')[0] ?? '';
  const returned = await callback(
    new NextRequest(
      `${appUrl}/auth/callback?state=${location.searchParams.get('state')}&code=code-1`,
      { headers: { cookie: `${name}=${value}` } },
    ),
  );
  return { started, loginCookie: line, returned };
}

describe('connexion : noms des cookies selon le schéma', () => {
  it('en HTTPS (PFE_WEB_ORIGIN) : __Host-pfe_login à usage unique, puis __Host-pfe_session.*', async () => {
    vi.stubEnv('PFE_WEB_ORIGIN', 'https://pfe.example');
    const { loginCookie, returned } = await loginRoundTrip('http://localhost:3000');

    expect(loginCookie).toMatch(/^__Host-pfe_login=v1\./);
    expect(loginCookie).toMatch(/Path=\/(;|$)/);
    expect(loginCookie).toMatch(/Secure/i);
    expect(loginCookie).toMatch(/Max-Age=600/);
    expect(loginCookie).not.toMatch(/Domain=/i);

    expect(returned.status).toBe(303);
    expect(returned.headers.get('location')).toBe('/pfe/avis');
    const cookies = setCookies(returned);
    // Cookie de la connexion en cours effacé (usage unique), au même nom et au même chemin.
    expect(cookies.get('__Host-pfe_login')).toMatch(/Max-Age=0/);
    expect(cookies.get('__Host-pfe_login')).toMatch(/Path=\/(;|$)/);
    expect(cookies.get('__Host-pfe_login')).toMatch(/Secure/i);
    expect(cookies.get('__Host-pfe_session.0')).toMatch(/Secure/i);
    expect(cookies.get('__Host-pfe_session.0')).toMatch(/Path=\/(;|$)/);
    expect([...cookies.keys()].some((name) => name.startsWith('pfe_'))).toBe(false);
    expect(readSession(cookieJar(returned), TEST_KEY, { secure: true })).not.toBe(null);
  });

  it('en HTTP (localhost, tunnel SSH) : noms actuels, pfe_login limité à /auth/callback', async () => {
    const { loginCookie, returned } = await loginRoundTrip('http://localhost:3000');

    expect(loginCookie).toMatch(/^pfe_login=v1\./);
    expect(loginCookie).toMatch(/Path=\/auth\/callback/);
    expect(loginCookie).not.toMatch(/Secure/i);
    const cookies = setCookies(returned);
    expect(cookies.get('pfe_login')).toMatch(/Max-Age=0/);
    expect(cookies.get('pfe_login')).toMatch(/Path=\/auth\/callback/);
    expect(cookies.get('pfe_session.0')).not.toMatch(/Secure/i);
    expect(readSession(cookieJar(returned), TEST_KEY, { secure: false })).not.toBe(null);
  });
});

describe('déconnexion (/auth/logout)', () => {
  const ISSUER = 'http://localhost:8080/realms/estin';
  const session = testSession({ refreshToken: 'jeton-a-fermer' });

  const logoutRequest = (headers: Record<string, string> = { 'sec-fetch-site': 'same-origin' }) =>
    new NextRequest('http://localhost:3000/auth/logout', {
      method: 'POST',
      headers: { cookie: sessionCookieHeader(session), ...headers },
    });

  /** Keycloak : la fermeture de session de serveur à serveur répond 204. */
  function stubKeycloak(
    answer: () => Promise<Response> = async () => new Response(null, { status: 204 }),
  ) {
    const fetchImpl = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => answer());
    vi.stubGlobal('fetch', fetchImpl);
    return fetchImpl;
  }

  function expectLoggedOut(response: Response) {
    expect(response.status).toBe(303);
    const location = new URL(response.headers.get('location') ?? '');
    expect(`${location.origin}${location.pathname}`).toBe(
      `${ISSUER}/protocol/openid-connect/logout`,
    );
    expect(location.searchParams.get('client_id')).toBe('estin-shell');
    expect(location.searchParams.get('post_logout_redirect_uri')).toBe(
      'http://localhost:3000/connexion',
    );
    expect(location.searchParams.get('id_token_hint')).toBe(session.idToken);
    expect(setCookies(response).get('pfe_session.0')).toMatch(/Max-Age=0/);
  }

  it('ferme d’abord la session Keycloak de serveur à serveur (jeton de rafraîchissement), puis redirige', async () => {
    const fetchImpl = stubKeycloak();
    const response = await logout(logoutRequest());

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(String(url)).toBe(`${INTERNAL}/protocol/openid-connect/logout`);
    expect(init?.method).toBe('POST');
    expect(new Headers(init?.headers).get('content-type')).toBe(
      'application/x-www-form-urlencoded',
    );
    expect(Object.fromEntries(new URLSearchParams(String(init?.body)))).toEqual({
      client_id: 'estin-shell',
      refresh_token: 'jeton-a-fermer',
    });
    // Délai court : la déconnexion ne reste pas suspendue à Keycloak.
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expectLoggedOut(response);
  });

  it('Keycloak injoignable ou en erreur : signalé dans le journal, la déconnexion continue', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    stubKeycloak(async () => {
      throw new TypeError('fetch failed');
    });
    expectLoggedOut(await logout(logoutRequest()));
    stubKeycloak(async () => Response.json({ error: 'invalid_grant' }, { status: 400 }));
    expectLoggedOut(await logout(logoutRequest()));
    expect(warn).toHaveBeenCalledTimes(2);
    expect(String(warn.mock.calls[0]?.[0])).toContain('[pfe-web]');
    // Jamais le jeton dans le journal.
    expect(JSON.stringify(warn.mock.calls)).not.toContain('jeton-a-fermer');
  });

  it('sans session : pas d’appel à Keycloak de serveur à serveur', async () => {
    const fetchImpl = stubKeycloak();
    const response = await logout(
      new NextRequest('http://localhost:3000/auth/logout', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin' },
      }),
    );
    expect(response.status).toBe(303);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('refusée depuis un autre site (Sec-Fetch-Site, ou Origin à défaut) : rien n’est fermé', async () => {
    const fetchImpl = stubKeycloak();
    const foreign: Record<string, string>[] = [
      { 'sec-fetch-site': 'cross-site' },
      { 'sec-fetch-site': 'same-site' },
      { origin: 'http://localhost:4000' },
    ];
    for (const headers of foreign) {
      const response = await logout(logoutRequest(headers));
      expect(response.status).toBe(403);
      expect(response.headers.getSetCookie()).toEqual([]);
    }
    expect(fetchImpl).not.toHaveBeenCalled();
    expectLoggedOut(await logout(logoutRequest({ origin: 'http://localhost:3000' })));
  });
});
