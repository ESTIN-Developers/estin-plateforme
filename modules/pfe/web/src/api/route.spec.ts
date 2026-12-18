import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET, POST } from '../app/api/v1/[...path]/route';
import { proxy } from '../proxy';
import { readSession } from '../auth/session';
import { TEST_SECRET, cookieJar, sessionCookieHeader, setCookies } from '../testing/requests';
import { TEST_KEY, fakeJwt, testSession, tokenResponse } from '../testing/tokens';

const TOKEN_URL = 'http://keycloak.test/realms/estin/protocol/openid-connect/token';
const API_URL = 'http://api.test:3333';

let calls: Request[];

function stubNetwork(keycloak: () => Response = () => tokenResponse()) {
  calls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      calls.push(request);
      if (request.url === TOKEN_URL) return keycloak();
      return Response.json({ ok: true });
    }),
  );
}

const apiCall = () => calls.find((call) => call.url.startsWith(API_URL));

beforeEach(() => {
  vi.stubEnv('PFE_WEB_SESSION_SECRET', TEST_SECRET);
  vi.stubEnv('PFE_API_URL', API_URL);
  vi.stubEnv('IDENTITY_INTERNAL_URL', 'http://keycloak.test/realms/estin');
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('route /api/v1/[...path]', () => {
  it('relaie avec le jeton de la session, sans renouveler un jeton encore valide', async () => {
    stubNetwork();
    const session = testSession();
    const response = await GET(
      new NextRequest('http://localhost:3000/api/v1/pfe/dashboard', {
        headers: { cookie: sessionCookieHeader(session) },
      }),
    );
    expect(response.status).toBe(200);
    expect(calls.map((call) => call.url)).toEqual([`${API_URL}/api/v1/pfe/dashboard`]);
    expect(apiCall()?.headers.get('authorization')).toBe(`Bearer ${session.accessToken}`);
    expect(apiCall()?.headers.get('cookie')).toBe(null);
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it('renouvelle un jeton bientôt expiré, relaie avec le nouveau et repose les cookies', async () => {
    const fresh = fakeJwt({ person_id: 'etu-0001', roles: ['student'], fresh: true });
    stubNetwork(() => tokenResponse({ access_token: fresh }));
    const response = await POST(
      new NextRequest('http://localhost:3000/api/v1/pfe/applications', {
        method: 'POST',
        body: JSON.stringify({ subjectRef: 'PFE-2027-014' }),
        headers: {
          'content-type': 'application/json',
          cookie: sessionCookieHeader(testSession({ accessExpiresAt: Date.now() + 10_000 })),
        },
      }),
    );

    expect(calls[0]?.url).toBe(TOKEN_URL);
    expect(apiCall()?.headers.get('authorization')).toBe(`Bearer ${fresh}`);
    expect(await apiCall()?.json()).toEqual({ subjectRef: 'PFE-2027-014' });
    const cookies = setCookies(response);
    expect(cookies.get('pfe_session.0')).toMatch(/HttpOnly/i);
    expect(cookies.get('pfe_session.0')).toMatch(/SameSite=lax/i);
    const renewed = readSession(cookieJar(response), TEST_KEY, { secure: false });
    expect(renewed?.accessToken).toBe(fresh);
  });

  it('renouvellements simultanés (page et appels d’API) : un seul appel à Keycloak', async () => {
    let answer: () => void = () => undefined;
    const keycloakAnswered = new Promise<void>((resolve) => {
      answer = resolve;
    });
    calls = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(input, init);
        calls.push(request);
        if (request.url === TOKEN_URL) {
          await keycloakAnswered;
          return tokenResponse();
        }
        return Response.json({ ok: true });
      }),
    );
    const cookie = sessionCookieHeader(testSession({ accessExpiresAt: Date.now() + 10_000 }));
    const pending = Promise.all([
      proxy(new NextRequest('http://localhost:3000/pfe/etudiant', { headers: { cookie } })),
      GET(new NextRequest('http://localhost:3000/api/v1/pfe/dashboard', { headers: { cookie } })),
      GET(
        new NextRequest('http://localhost:3000/api/v1/pfe/notifications', { headers: { cookie } }),
      ),
    ]);
    answer();
    const responses = await pending;

    expect(calls.filter((call) => call.url === TOKEN_URL)).toHaveLength(1);
    for (const response of responses) {
      expect(readSession(cookieJar(response), TEST_KEY, { secure: false })?.refreshToken).toBe(
        'nouveau-jeton-de-rafraichissement',
      );
    }
  });

  it('sans session, relaie sans jeton : l’API répond 401', async () => {
    stubNetwork();
    await GET(new NextRequest('http://localhost:3000/api/v1/pfe/dashboard'));
    expect(apiCall()?.headers.get('authorization')).toBe(null);
  });

  it('session refusée par Keycloak : efface les cookies et relaie sans jeton', async () => {
    stubNetwork(() => Response.json({ error: 'invalid_grant' }, { status: 400 }));
    const response = await GET(
      new NextRequest('http://localhost:3000/api/v1/pfe/dashboard', {
        headers: { cookie: sessionCookieHeader(testSession({ accessExpiresAt: Date.now() - 1 })) },
      }),
    );
    expect(apiCall()?.headers.get('authorization')).toBe(null);
    expect(setCookies(response).get('pfe_session.0')).toMatch(/Max-Age=0/i);
  });

  it('en HTTPS (PFE_WEB_ORIGIN), lit les cookies __Host- et ignore les noms sans préfixe', async () => {
    vi.stubEnv('PFE_WEB_ORIGIN', 'https://pfe.example');
    stubNetwork();
    const session = testSession();
    await GET(
      new NextRequest('http://localhost:3000/api/v1/pfe/dashboard', {
        headers: { cookie: sessionCookieHeader(session, '', true) },
      }),
    );
    expect(apiCall()?.headers.get('authorization')).toBe(`Bearer ${session.accessToken}`);

    stubNetwork();
    await GET(
      new NextRequest('http://localhost:3000/api/v1/pfe/dashboard', {
        headers: { cookie: sessionCookieHeader(session, '', false) },
      }),
    );
    expect(apiCall()?.headers.get('authorization')).toBe(null);
  });

  it('refuse une écriture venue d’un autre site, sans appeler l’API', async () => {
    stubNetwork();
    const response = await POST(
      new NextRequest('http://localhost:3000/api/v1/pfe/applications', {
        method: 'POST',
        body: '{}',
        headers: { 'sec-fetch-site': 'same-site', cookie: sessionCookieHeader(testSession()) },
      }),
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: 'AUTH_FORBIDDEN' });
    expect(calls).toEqual([]);
  });

  it('sans Sec-Fetch-Site, refuse une écriture dont l’Origin n’est pas celle de l’application', async () => {
    stubNetwork();
    const write = (origin: string) =>
      POST(
        new NextRequest('http://localhost:3000/api/v1/pfe/applications', {
          method: 'POST',
          body: '{}',
          headers: { origin, cookie: sessionCookieHeader(testSession()) },
        }),
      );
    expect((await write('http://localhost:4000')).status).toBe(403);
    expect(calls).toEqual([]);
    expect((await write('http://localhost:3000')).status).toBe(200);
    expect(apiCall()).toBeDefined();
  });

  it('compare l’Origin à PFE_WEB_ORIGIN quand elle est posée (derrière un relais HTTPS)', async () => {
    vi.stubEnv('PFE_WEB_ORIGIN', 'https://pfe.example');
    stubNetwork();
    const write = (origin: string) =>
      POST(
        new NextRequest('http://localhost:3000/api/v1/pfe/applications', {
          method: 'POST',
          body: '{}',
          headers: { origin },
        }),
      );
    expect((await write('http://localhost:3000')).status).toBe(403);
    expect((await write('https://pfe.example')).status).toBe(200);
  });
});
