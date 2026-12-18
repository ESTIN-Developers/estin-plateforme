import { describe, expect, it, vi } from 'vitest';
import { TEST_CONFIG, TEST_KEY, fakeJwt, testSession, tokenResponse } from '../testing/tokens';
import {
  clearSessionCookies,
  cookieNames,
  needsRefresh,
  readSession,
  refreshSession,
  sessionCookieNames,
  sessionCookieWrites,
  type CookieWrite,
} from './session';

const now = 1_800_000_000_000;
const jar = (writes: CookieWrite[]) => ({
  getAll: () => writes.filter((w) => w.value).map(({ name, value }) => ({ name, value })),
});

/** Session réaliste : jetons de la taille de ceux de Keycloak (environ 1,5 Ko chacun). */
const bigSession = testSession(
  {
    accessToken: fakeJwt({ person_id: 'ens-0009', roles: ['teacher'], pad: 'a'.repeat(1400) }),
    refreshToken: 'r'.repeat(900),
    idToken: fakeJwt({ nonce: 'n', pad: 'b'.repeat(1200) }),
  },
  now,
);

describe('session en cookies', () => {
  it('découpe le chiffré en cookies de moins de 4 Ko, httpOnly, SameSite=Lax', () => {
    const writes = sessionCookieWrites(bigSession, {
      key: TEST_KEY,
      secure: true,
      existing: [],
      now,
    });
    const chunks = writes.filter((w) => w.value);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.map((w) => w.name)).toEqual(chunks.map((_, i) => `__Host-pfe_session.${i}`));
    for (const write of chunks) {
      expect(write.name.length + write.value.length).toBeLessThan(4000);
      expect(write.options).toEqual({
        httpOnly: true,
        sameSite: 'lax',
        secure: true,
        path: '/',
        maxAge: 3600,
      });
      expect(write.value).not.toContain('ens-0009');
    }
    expect(readSession(jar(writes), TEST_KEY, { secure: true, now })).toEqual(bigSession);
  });

  it('efface les morceaux d’une session précédente plus longue, même absents de la requête', () => {
    const writes = sessionCookieWrites(testSession({}, now), {
      key: TEST_KEY,
      secure: false,
      existing: ['pfe_session.0', 'pfe_session.1', 'pfe_session.2', 'pfe_session.12'],
      now,
    });
    expect(writes.filter((w) => w.value).map((w) => w.name)).toEqual(['pfe_session.0']);
    const cleared = writes.filter((w) => w.options.maxAge === 0).map((w) => w.name);
    // Plage fixe au-delà des morceaux écrits, plus tout autre morceau présent sur la requête.
    expect(cleared).toEqual([
      'pfe_session.1',
      'pfe_session.2',
      'pfe_session.3',
      'pfe_session.4',
      'pfe_session.5',
      'pfe_session.6',
      'pfe_session.7',
      'pfe_session.12',
    ]);
  });

  it('N+1 morceaux puis N morceaux (réponses de requêtes simultanées) : la session se relit', () => {
    /** Cookies du navigateur : chaque réponse pose ou efface ses cookies, dans l'ordre d'arrivée. */
    const browser = new Map<string, string>();
    const receive = (writes: CookieWrite[]) => {
      for (const write of writes) {
        if (write.options.maxAge === 0) browser.delete(write.name);
        else browser.set(write.name, write.value);
      }
    };
    const sized = (chars: number) => testSession({ refreshToken: 'r'.repeat(chars) }, now);
    const longer = sized(7_000);
    const shorter = sized(5_000);
    const write = (session: ReturnType<typeof sized>) =>
      sessionCookieWrites(session, { key: TEST_KEY, secure: true, existing: [], now });
    const longerWrites = write(longer);
    const shorterWrites = write(shorter);
    const count = (writes: CookieWrite[]) => writes.filter((w) => w.value).length;
    expect(count(longerWrites)).toBe(count(shorterWrites) + 1);

    // La seconde requête partait avec les cookies d'avant (`existing` vide) : elle ignore le
    // morceau N+1 posé par la première, mais l'efface quand même.
    receive(longerWrites);
    receive(shorterWrites);
    const jarOf = () => ({ getAll: () => [...browser].map(([name, value]) => ({ name, value })) });
    expect(readSession(jarOf(), TEST_KEY, { secure: true, now })).toEqual(shorter);
    receive(longerWrites);
    expect(readSession(jarOf(), TEST_KEY, { secure: true, now })).toEqual(longer);
  });

  it('ignore les morceaux effacés que `cookies()` relit après le proxy (valeur absente ou vide)', () => {
    // Page rendue juste après un renouvellement par le proxy : Next ajoute aux cookies de la
    // requête ceux que le proxy pose, effacements compris (`pfe_session.2=; Max-Age=0`), relus
    // sans valeur. Ils ne doivent pas s'accoler au chiffré (« …undefinedundefined… »).
    const writes = sessionCookieWrites(bigSession, {
      key: TEST_KEY,
      secure: false,
      existing: [],
      now,
    });
    const rendered = writes.map(({ name, value }) => ({
      name,
      value: value || (name.endsWith('.2') ? '' : undefined),
    }));
    expect(rendered.filter((cookie) => !cookie.value).length).toBeGreaterThan(1);
    expect(readSession({ getAll: () => rendered }, TEST_KEY, { secure: false, now })).toEqual(
      bigSession,
    );
  });

  it('ne lit rien sans cookie, avec un morceau manquant ou falsifié, ou après l’échéance', () => {
    const writes = sessionCookieWrites(bigSession, {
      key: TEST_KEY,
      secure: false,
      existing: [],
      now,
    }).filter((w) => w.value);
    const read = (cookies: CookieWrite[], at = now) =>
      readSession(jar(cookies), TEST_KEY, { secure: false, now: at });
    expect(readSession({ getAll: () => [] }, TEST_KEY, { secure: false, now })).toBe(null);
    expect(read(writes.slice(1))).toBe(null);
    expect(read(writes.slice(0, -1))).toBe(null);
    const tampered = writes.map((w, i) => (i === 0 ? { ...w, value: `${w.value}x` } : w));
    expect(read(tampered)).toBe(null);
    expect(read(writes, now + 3_600_000)).toBe(null);
  });

  it('nomme et efface les seuls cookies de session', () => {
    const cookies = {
      getAll: () => [
        { name: 'pfe_session.0', value: 'a' },
        { name: 'pfe_session.1', value: 'b' },
        { name: 'pfe_login', value: 'c' },
        { name: 'autre', value: 'd' },
      ],
    };
    expect(sessionCookieNames(cookies, false)).toEqual(['pfe_session.0', 'pfe_session.1']);
    expect(clearSessionCookies(sessionCookieNames(cookies, false), false)).toEqual([
      expect.objectContaining({
        name: 'pfe_session.0',
        value: '',
        options: expect.objectContaining({ maxAge: 0 }),
      }),
      expect.objectContaining({
        name: 'pfe_session.1',
        value: '',
        options: expect.objectContaining({ maxAge: 0 }),
      }),
    ]);
  });

  it('en HTTPS, préfixe __Host- (Secure, Path=/, sans Domain) ; en HTTP, noms simples', () => {
    expect(cookieNames(true)).toEqual({
      session: '__Host-pfe_session',
      login: '__Host-pfe_login',
      loginPath: '/',
    });
    expect(cookieNames(false)).toEqual({
      session: 'pfe_session',
      login: 'pfe_login',
      loginPath: '/auth/callback',
    });
    const secure = sessionCookieWrites(bigSession, {
      key: TEST_KEY,
      secure: true,
      existing: [],
      now,
    }).filter((w) => w.value);
    for (const write of secure) {
      expect(write.name).toMatch(/^__Host-pfe_session\.\d$/);
      expect(write.options).toMatchObject({ secure: true, path: '/' });
      expect(write.options).not.toHaveProperty('domain');
    }
    const plain = sessionCookieWrites(bigSession, {
      key: TEST_KEY,
      secure: false,
      existing: [],
      now,
    }).filter((w) => w.value);
    expect(plain.map((w) => w.name)).toEqual(plain.map((_, i) => `pfe_session.${i}`));
    expect(plain[0]?.options.secure).toBe(false);
  });

  it('ne lit que les cookies au nom du schéma courant (pas de cookie posé par un voisin en HTTPS)', () => {
    const plain = sessionCookieWrites(bigSession, {
      key: TEST_KEY,
      secure: false,
      existing: [],
      now,
    });
    const prefixed = sessionCookieWrites(bigSession, {
      key: TEST_KEY,
      secure: true,
      existing: [],
      now,
    });
    // Un cookie sans préfixe a pu être posé par un sous-domaine voisin ou en HTTP : ignoré en HTTPS.
    expect(readSession(jar(plain), TEST_KEY, { secure: true, now })).toBe(null);
    expect(readSession(jar(prefixed), TEST_KEY, { secure: false, now })).toBe(null);
    expect(readSession(jar(prefixed), TEST_KEY, { secure: true, now })).toEqual(bigSession);
    const both = { getAll: () => [...jar(plain).getAll(), ...jar(prefixed).getAll()] };
    const written = (writes: CookieWrite[]) => writes.filter((w) => w.value).map((w) => w.name);
    expect(sessionCookieNames(both, true)).toEqual(written(prefixed));
    expect(sessionCookieNames(both, false)).toEqual(written(plain));
  });

  it('renouvelle le jeton d’accès moins d’une minute avant son échéance', () => {
    expect(needsRefresh(testSession({ accessExpiresAt: now + 61_000 }, now), now)).toBe(false);
    expect(needsRefresh(testSession({ accessExpiresAt: now + 59_000 }, now), now)).toBe(true);
    expect(needsRefresh(testSession({ accessExpiresAt: now - 1 }, now), now)).toBe(true);
  });
});

describe('renouvellement de la session', () => {
  it('échange le jeton de rafraîchissement au point de jeton interne', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => tokenResponse({ id_token: undefined }));
    const session = testSession({}, now);
    const result = await refreshSession(session, TEST_CONFIG, fetchImpl, now);

    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.session.refreshToken).toBe('nouveau-jeton-de-rafraichissement');
    expect(result.session.accessExpiresAt).toBe(now + 900_000);
    expect(result.session.expiresAt).toBe(now + 3_600_000);
    // Pas de nouveau jeton d'identité : le précédent reste, pour la déconnexion.
    expect(result.session.idToken).toBe(session.idToken);

    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe('http://keycloak:8080/realms/estin/protocol/openid-connect/token');
    const form = new URLSearchParams(String(init?.body));
    expect(Object.fromEntries(form)).toEqual({
      grant_type: 'refresh_token',
      refresh_token: 'jeton-de-rafraichissement',
      client_id: 'estin-shell',
    });
  });

  it('un seul appel à Keycloak pour des renouvellements simultanés du même jeton', async () => {
    let answer: (response: Response) => void = () => undefined;
    const fetchImpl = vi.fn<typeof fetch>(
      () =>
        new Promise<Response>((resolve) => {
          answer = resolve;
        }),
    );
    const session = testSession({ refreshToken: 'jeton-partage' }, now);
    const first = refreshSession(session, TEST_CONFIG, fetchImpl, now);
    const second = refreshSession(session, TEST_CONFIG, fetchImpl, now);
    answer(tokenResponse());
    const [a, b] = await Promise.all([first, second]);

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(a.status).toBe('ok');
    expect(b).toEqual(a);

    // Réglé : l'entrée est retirée, un renouvellement suivant rappelle Keycloak.
    const later = vi.fn<typeof fetch>(async () => tokenResponse());
    expect((await refreshSession(session, TEST_CONFIG, later, now)).status).toBe('ok');
    expect(later).toHaveBeenCalledTimes(1);
  });

  it('retire aussi l’entrée après un refus ; des jetons différents ne se partagent rien', async () => {
    const refused = vi.fn<typeof fetch>(async () =>
      Response.json({ error: 'invalid_grant' }, { status: 400 }),
    );
    const one = testSession({ refreshToken: 'jeton-a' }, now);
    const other = testSession({ refreshToken: 'jeton-b' }, now);
    await Promise.all([
      refreshSession(one, TEST_CONFIG, refused, now),
      refreshSession(other, TEST_CONFIG, refused, now),
    ]);
    expect(refused).toHaveBeenCalledTimes(2);
    await refreshSession(one, TEST_CONFIG, refused, now);
    expect(refused).toHaveBeenCalledTimes(3);
  });

  it('distingue un refus de Keycloak (session finie) d’une panne', async () => {
    const session = testSession({}, now);
    const refused = vi.fn<typeof fetch>(async () =>
      Response.json({ error: 'invalid_grant' }, { status: 400 }),
    );
    const down = vi.fn<typeof fetch>(async () => {
      throw new TypeError('fetch failed');
    });
    const broken = vi.fn<typeof fetch>(async () => new Response('oups', { status: 502 }));
    expect(await refreshSession(session, TEST_CONFIG, refused, now)).toEqual({
      status: 'rejected',
    });
    expect(await refreshSession(session, TEST_CONFIG, down, now)).toEqual({
      status: 'unavailable',
    });
    expect(await refreshSession(session, TEST_CONFIG, broken, now)).toEqual({
      status: 'unavailable',
    });
  });
});
