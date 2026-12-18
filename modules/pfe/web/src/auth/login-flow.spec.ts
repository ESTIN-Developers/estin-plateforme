import { describe, expect, it, vi } from 'vitest';
import { TEST_CONFIG, TEST_KEY, fakeJwt, tokenResponse } from '../testing/tokens';
import { completeLogin, startLogin } from './login-flow';
import { codeChallengeS256 } from './pkce';
import { seal } from './seal';

function start(returnTo: unknown = '/pfe/etudiant/sujets', secure = false) {
  const { location, cookie } = startLogin({
    config: TEST_CONFIG,
    origin: secure ? 'https://pfe.example' : 'http://localhost:3000',
    returnTo,
    key: TEST_KEY,
    secure,
  });
  const url = new URL(location);
  return { url, cookie, state: url.searchParams.get('state') ?? '' };
}

/** Jeton d'identité de Keycloak pour le client `estin-shell`, valable 5 minutes. */
const idToken = (claims: Record<string, unknown>) =>
  fakeJwt({
    aud: 'estin-shell',
    azp: 'estin-shell',
    exp: Math.floor(Date.now() / 1000) + 300,
    ...claims,
  });

/** Keycloak : renvoie un jeton d'identité portant le `nonce` de la demande. */
function keycloak(url: URL, claims: Record<string, unknown> = {}) {
  return vi.fn<typeof fetch>(async () =>
    tokenResponse({ id_token: idToken({ nonce: url.searchParams.get('nonce'), ...claims }) }),
  );
}

describe('début de la connexion (/auth/login)', () => {
  it('envoie vers Keycloak : client public, code d’autorisation, défi PKCE S256', () => {
    const { url, cookie } = start();
    expect(`${url.origin}${url.pathname}`).toBe(
      'http://localhost:8080/realms/estin/protocol/openid-connect/auth',
    );
    expect(url.searchParams.get('client_id')).toBe('estin-shell');
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('scope')).toBe('openid profile email');
    expect(url.searchParams.get('redirect_uri')).toBe('http://localhost:3000/auth/callback');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('code_challenge')).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(url.searchParams.get('state')).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(url.searchParams.get('nonce')).toMatch(/^[A-Za-z0-9_-]{43}$/);
    // Le vérificateur ne quitte jamais le serveur : ni dans l'adresse, ni en clair dans le cookie.
    expect(cookie).toMatchObject({
      name: 'pfe_login',
      options: { httpOnly: true, sameSite: 'lax', path: '/auth/callback', maxAge: 600 },
    });
    expect(cookie.value).toMatch(/^v1\./);
  });

  it('en HTTPS, cookie __Host-pfe_login : Secure, Path=/, 10 minutes', () => {
    const { url, cookie } = start('/pfe', true);
    expect(url.searchParams.get('redirect_uri')).toBe('https://pfe.example/auth/callback');
    expect(cookie).toMatchObject({
      name: '__Host-pfe_login',
      options: { httpOnly: true, sameSite: 'lax', secure: true, path: '/', maxAge: 600 },
    });
  });
});

describe('retour de Keycloak (/auth/callback)', () => {
  it('vérifie le state, échange le code avec le vérificateur PKCE et ouvre la session', async () => {
    const { url, cookie, state } = start('/pfe/etudiant/sujets?page=2');
    const fetchImpl = keycloak(url);
    const outcome = await completeLogin({
      config: TEST_CONFIG,
      key: TEST_KEY,
      params: new URLSearchParams({ state, code: 'code-1', iss: TEST_CONFIG.issuerUrl }),
      pendingCookie: cookie.value,
      fetchImpl,
    });

    expect(outcome).toMatchObject({ status: 'ok', returnTo: '/pfe/etudiant/sujets?page=2' });
    const [tokenUrl, init] = fetchImpl.mock.calls[0] ?? [];
    expect(tokenUrl).toBe('http://keycloak:8080/realms/estin/protocol/openid-connect/token');
    const form = new URLSearchParams(String(init?.body));
    expect(form.get('grant_type')).toBe('authorization_code');
    expect(form.get('code')).toBe('code-1');
    expect(form.get('client_id')).toBe('estin-shell');
    expect(form.get('redirect_uri')).toBe('http://localhost:3000/auth/callback');
    expect(codeChallengeS256(form.get('code_verifier') ?? '')).toBe(
      url.searchParams.get('code_challenge'),
    );
  });

  it('revient à /pfe quand la page demandée n’est pas une page de l’application', async () => {
    const { url, cookie, state } = start('https://evil.example/');
    const outcome = await completeLogin({
      config: TEST_CONFIG,
      key: TEST_KEY,
      params: new URLSearchParams({ state, code: 'c' }),
      pendingCookie: cookie.value,
      fetchImpl: keycloak(url),
    });
    expect(outcome).toMatchObject({ status: 'ok', returnTo: '/pfe' });
  });

  it('refuse un state absent, différent, ou sans connexion en cours, sans appeler Keycloak', async () => {
    const { url, cookie, state } = start();
    const fetchImpl = keycloak(url);
    const attempt = (params: Record<string, string>, pendingCookie: string | null = cookie.value) =>
      completeLogin({
        config: TEST_CONFIG,
        key: TEST_KEY,
        params: new URLSearchParams(params),
        pendingCookie: pendingCookie ?? undefined,
        fetchImpl,
      });

    expect(await attempt({ code: 'c' })).toEqual({ status: 'failed', reason: 'etat' });
    expect(await attempt({ code: 'c', state: `${state.slice(1)}x` })).toEqual({
      status: 'failed',
      reason: 'etat',
    });
    expect(await attempt({ code: 'c', state }, null)).toEqual({
      status: 'failed',
      reason: 'etat',
    });
    // Cookie d'un autre usage (session) présenté à la place de la connexion en cours.
    const forged = seal({ state }, { key: TEST_KEY, purpose: 'session', maxAgeSeconds: 60 });
    expect(await attempt({ code: 'c', state }, forged)).toEqual({
      status: 'failed',
      reason: 'etat',
    });
    // Émetteur d'un autre serveur d'identité (RFC 9207).
    expect(await attempt({ code: 'c', state, iss: 'https://idp.evil.example' })).toEqual({
      status: 'failed',
      reason: 'etat',
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('refuse un jeton d’identité dont le nonce diffère', async () => {
    const { cookie, state } = start();
    const outcome = await completeLogin({
      config: TEST_CONFIG,
      key: TEST_KEY,
      params: new URLSearchParams({ state, code: 'c' }),
      pendingCookie: cookie.value,
      fetchImpl: vi.fn<typeof fetch>(async () =>
        tokenResponse({ id_token: idToken({ nonce: 'autre' }) }),
      ),
    });
    expect(outcome).toEqual({ status: 'failed', reason: 'etat' });
  });

  it('refuse un jeton d’identité émis pour un autre client, ou échu', async () => {
    const attempt = async (claims: Record<string, unknown>) => {
      const { url, cookie, state } = start();
      return completeLogin({
        config: TEST_CONFIG,
        key: TEST_KEY,
        params: new URLSearchParams({ state, code: 'c' }),
        pendingCookie: cookie.value,
        fetchImpl: keycloak(url, claims),
      });
    };
    const now = Math.floor(Date.now() / 1000);
    const failed = { status: 'failed', reason: 'etat' };
    expect(await attempt({ aud: 'autre-client', azp: 'autre-client' })).toEqual(failed);
    expect(await attempt({ aud: ['account'], azp: undefined })).toEqual(failed);
    expect(await attempt({ aud: undefined, azp: undefined })).toEqual(failed);
    expect(await attempt({ exp: now - 1 })).toEqual(failed);
    expect(await attempt({ exp: undefined })).toEqual(failed);
    expect(await attempt({ exp: String(now + 300) })).toEqual(failed);
    // `aud` peut être une liste ; `azp` seul suffit aussi.
    expect(await attempt({ aud: ['account', 'estin-shell'], azp: undefined })).toMatchObject({
      status: 'ok',
    });
    expect(await attempt({ aud: 'account', azp: 'estin-shell' })).toMatchObject({ status: 'ok' });
  });

  it('signale un refus de Keycloak et une panne', async () => {
    const { cookie, state } = start();
    const base = { config: TEST_CONFIG, key: TEST_KEY, pendingCookie: cookie.value };
    expect(
      await completeLogin({
        ...base,
        params: new URLSearchParams({ state, error: 'access_denied' }),
      }),
    ).toEqual({ status: 'failed', reason: 'refus' });
    expect(
      await completeLogin({
        ...base,
        params: new URLSearchParams({ state, code: 'c' }),
        fetchImpl: vi.fn<typeof fetch>(async () => {
          throw new TypeError('fetch failed');
        }),
      }),
    ).toEqual({ status: 'failed', reason: 'indisponible' });
  });
});
