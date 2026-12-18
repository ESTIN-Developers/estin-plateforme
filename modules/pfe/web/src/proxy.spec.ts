import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { NextRequest, NextResponse } from 'next/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { readSession } from './auth/session';
import { proxy } from './proxy';
import { TEST_SECRET, sessionCookieHeader, setCookies } from './testing/requests';
import { TEST_KEY, fakeJwt, testSession, tokenResponse } from './testing/tokens';

/**
 * Fusion des cookies par Next 16.4.6 (`mergeMiddlewareCookies`, non exportée, de
 * `next/dist/server/async-storage/request-store.js`), reproduite par `renderedCookies` : c'est elle
 * qui a causé N-9. Seul `splitCookiesString` (`next/dist/server/web/utils`) n'a pas d'équivalent
 * public : il est chargé à part, avec un message clair s'il change de place ; le test « la fusion
 * de Next n'a pas changé » rougit si Next modifie la fonction reproduite. À revoir à chaque montée
 * de version de Next.
 */
const NEXT_MERGE_FILE = 'next/dist/server/async-storage/request-store.js';
const NEXT_INTERNAL_MOVED =
  'proxy.spec.ts reproduit mergeMiddlewareCookies de Next 16.4.6 : interne de Next introuvable ou ' +
  'modifiée après une montée de version ; vérifier la nouvelle fusion des cookies (' +
  NEXT_MERGE_FILE +
  ') et mettre renderedCookies à jour.';

let splitCookiesString: (value: string) => string[];

beforeAll(async () => {
  const utils: Record<string, unknown> = await import('next/dist/server/web/utils').catch(
    () => ({}),
  );
  if (typeof utils['splitCookiesString'] !== 'function') throw new Error(NEXT_INTERNAL_MOVED);
  splitCookiesString = utils['splitCookiesString'] as typeof splitCookiesString;
});

/**
 * Cookies que lit la page rendue derrière le proxy (`cookies()` de `next/headers`), comme les
 * construit Next : en-tête `Cookie` remplacé par le proxy (`x-middleware-request-cookie`), puis
 * ajout des cookies posés par le proxy (`x-middleware-set-cookie`), effacements compris. Mêmes
 * classes que Next (`RequestCookies`, `ResponseCookies`), prises par l'API publique.
 */
function renderedCookies(response: Response) {
  const cookies = new NextRequest('http://localhost:3000/', {
    headers: { cookie: response.headers.get('x-middleware-request-cookie') ?? '' },
  }).cookies;
  const set = new Headers();
  for (const line of splitCookiesString(response.headers.get('x-middleware-set-cookie') ?? '')) {
    set.append('set-cookie', line);
  }
  for (const cookie of new NextResponse(null, { headers: set }).cookies.getAll()) {
    cookies.set(cookie);
  }
  return cookies;
}

function readNextFile(path: string): string {
  try {
    return readFileSync(createRequire(import.meta.url).resolve(path), 'utf8');
  } catch {
    throw new Error(NEXT_INTERNAL_MOVED);
  }
}

describe('reproduction de la fusion des cookies de Next (N-9)', () => {
  it('la fusion de Next n’a pas changé depuis la copie (Next 16.4.6)', () => {
    const source = readNextFile(NEXT_MERGE_FILE);
    const merge = /function mergeMiddlewareCookies\([\s\S]*?\n\}/.exec(source)?.[0] ?? '';
    for (const step of [
      "headers['x-middleware-set-cookie']",
      'splitCookiesString)(setCookieValue)',
      "responseHeaders.append('set-cookie', cookie)",
      'ResponseCookies(responseHeaders)',
      'responseCookies.getAll()',
      'existingCookies.set(cookie)',
    ]) {
      expect(merge.includes(step), `${NEXT_INTERNAL_MOVED} (étape : ${step})`).toBe(true);
    }
  });
});

beforeEach(() => {
  vi.stubEnv('PFE_WEB_SESSION_SECRET', TEST_SECRET);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const page = (cookie?: string) =>
  new NextRequest('http://localhost:3000/pfe/etudiant/sujets?page=2', {
    headers: cookie ? { cookie } : {},
  });

describe('proxy des pages /pfe', () => {
  it('sans session, renvoie vers la connexion avec la page demandée', async () => {
    const response = await proxy(page());
    expect(response.status).toBe(307);
    const location = new URL(response.headers.get('location') ?? '');
    expect(location.pathname).toBe('/connexion');
    expect(location.searchParams.get('returnTo')).toBe('/pfe/etudiant/sujets?page=2');
  });

  it('session falsifiée ou échue : connexion, et les cookies sont effacés', async () => {
    const response = await proxy(page('pfe_session.0=v1.faux'));
    expect(new URL(response.headers.get('location') ?? '').pathname).toBe('/connexion');
    expect(setCookies(response).get('pfe_session.0')).toMatch(/Max-Age=0/i);
  });

  it('laisse passer une session valide sans appeler Keycloak', async () => {
    const fetchImpl = vi.fn();
    vi.stubGlobal('fetch', fetchImpl);
    const response = await proxy(page(sessionCookieHeader(testSession())));
    expect(response.headers.get('x-middleware-next')).toBe('1');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('renouvelle un jeton bientôt expiré : cookies de la réponse et de la requête rendue', async () => {
    const fresh = fakeJwt({ person_id: 'etu-0001', roles: ['student'], fresh: true });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => tokenResponse({ access_token: fresh })),
    );
    const response = await proxy(
      page(sessionCookieHeader(testSession({ accessExpiresAt: Date.now() + 5_000 }))),
    );
    expect(response.headers.get('x-middleware-next')).toBe('1');
    const written = setCookies(response).get('pfe_session.0') ?? '';
    expect(written).toMatch(/HttpOnly/i);
    const value = written.slice('pfe_session.0='.length).split(';')[0] ?? '';
    // La page rendue lit la session renouvelée (en-têtes de requête remplacés par le proxy).
    expect(response.headers.get('x-middleware-override-headers')).toContain('cookie');
    expect(response.headers.get('x-middleware-request-cookie')).toContain(value);
  });

  it('la page rendue juste après le renouvellement lit la session renouvelée (N-9)', async () => {
    // Retour sur un onglet resté inactif : le jeton d'accès expire, le proxy le renouvelle. La mise
    // en page (`currentSession()`) doit lire la nouvelle session, sinon elle renvoie vers
    // `/connexion?returnTo=%2Fpfe` alors que la session est valide.
    const fresh = fakeJwt({ person_id: 'etu-0001', roles: ['student'], fresh: true });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => tokenResponse({ access_token: fresh })),
    );
    const response = await proxy(
      page(sessionCookieHeader(testSession({ accessExpiresAt: Date.now() - 1 }))),
    );
    expect(response.headers.get('x-middleware-next')).toBe('1');
    const session = readSession(renderedCookies(response), TEST_KEY, { secure: false });
    expect(session?.accessToken).toBe(fresh);
  });

  it('passe à la page rendue le chemin demandé, jamais celui envoyé par le navigateur (N-10)', async () => {
    vi.stubGlobal('fetch', vi.fn());
    const request = page(sessionCookieHeader(testSession()));
    request.headers.set('x-pfe-requested-path', '//site.example');
    const response = await proxy(request);
    expect(response.headers.get('x-middleware-next')).toBe('1');
    expect(response.headers.get('x-middleware-override-headers')).toContain('x-pfe-requested-path');
    expect(response.headers.get('x-middleware-request-x-pfe-requested-path')).toBe(
      '/pfe/etudiant/sujets?page=2',
    );
  });

  it('après un renouvellement aussi, la page rendue connaît le chemin demandé (N-10)', async () => {
    const fresh = fakeJwt({ person_id: 'etu-0001', roles: ['student'], fresh: true });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => tokenResponse({ access_token: fresh })),
    );
    const response = await proxy(
      page(sessionCookieHeader(testSession({ accessExpiresAt: Date.now() - 1 }))),
    );
    expect(response.headers.get('x-middleware-request-x-pfe-requested-path')).toBe(
      '/pfe/etudiant/sujets?page=2',
    );
    expect(readSession(renderedCookies(response), TEST_KEY, { secure: false })?.accessToken).toBe(
      fresh,
    );
  });

  it('session refusée par Keycloak : connexion', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ error: 'invalid_grant' }, { status: 400 })),
    );
    const response = await proxy(
      page(sessionCookieHeader(testSession({ accessExpiresAt: Date.now() - 1 }))),
    );
    expect(new URL(response.headers.get('location') ?? '').pathname).toBe('/connexion');
  });
});
