import type { CookieSource, Session } from '../auth/session';
import { sessionCookieWrites } from '../auth/session';
import { TEST_KEY } from './tokens';

/** Secret dont dérive `TEST_KEY` : à poser dans l'environnement des tests des routes. */
export const TEST_SECRET = 'secret-de-test-de-l-application-web-pfe-0123456789';

/**
 * En-tête `Cookie` d'une requête portant la session (`secure` : noms `__Host-` de l'application
 * servie en HTTPS).
 */
export function sessionCookieHeader(session: Session, extra = '', secure = false): string {
  const writes = sessionCookieWrites(session, { key: TEST_KEY, secure, existing: [] });
  return [...writes.filter((w) => w.value).map((w) => `${w.name}=${w.value}`), extra]
    .filter(Boolean)
    .join('; ');
}

/** Cookies posés par une réponse : nom → attributs bruts. */
export function setCookies(response: Response): Map<string, string> {
  return new Map(
    response.headers.getSetCookie().map((line) => [line.slice(0, line.indexOf('=')), line]),
  );
}

/** Valeurs des cookies posés (non vides) par une réponse, lisibles comme ceux d'une requête. */
export function cookieJar(response: Response): CookieSource {
  const values = [...setCookies(response)]
    .map(([name, line]) => ({ name, value: line.slice(name.length + 1).split(';')[0] ?? '' }))
    .filter((cookie) => cookie.value);
  return { getAll: () => values };
}
