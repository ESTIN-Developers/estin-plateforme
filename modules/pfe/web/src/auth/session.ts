import { refreshTokens, type TokenSet } from './oidc';
import { sessionSecret, type WebConfig } from './config';
import { deriveKey, seal, unseal } from './seal';

/**
 * Session de l'utilisateur : les jetons de Keycloak, gardés côté serveur dans des cookies `httpOnly`
 * (illisibles par le JavaScript des pages), `SameSite=Lax`, chiffrés (AES-256-GCM, `./seal`).
 * Le chiffré dépasse la taille d'un cookie (4 Ko) : il est découpé en `pfe_session.0`,
 * `pfe_session.1`… (`__Host-pfe_session.0`… en HTTPS, voir `cookieNames`).
 */
export interface Session {
  accessToken: string;
  refreshToken: string;
  /** Pour la déconnexion de Keycloak (`id_token_hint`). */
  idToken: string | undefined;
  /** Échéance du jeton d'accès (ms depuis l'époque). */
  accessExpiresAt: number;
  /** Échéance de la session : celle du jeton de rafraîchissement (ms). */
  expiresAt: number;
}

/** Clé de chiffrement des cookies, dérivée de `PFE_WEB_SESSION_SECRET`. */
export const sessionKey = (env: Record<string, string | undefined> = process.env) =>
  deriveKey(sessionSecret(env));

/** Adresse de retour de Keycloak (`redirect_uri`), seule lectrice du cookie de connexion en HTTP. */
export const CALLBACK_PATH = '/auth/callback';
export const LOGIN_MAX_AGE_SECONDS = 600;

/** Noms des cookies de l'application, selon le schéma sous lequel elle est servie. */
export interface CookieNames {
  /** Préfixe des morceaux de session (`<session>.0`, `<session>.1`…). */
  session: string;
  /** Connexion en cours (`state`, vérificateur PKCE, `nonce`, page de retour), lue au retour. */
  login: string;
  loginPath: string;
}

/**
 * En HTTPS, préfixe `__Host-` : le navigateur n'accepte le cookie que `Secure`, avec `Path=/` et sans
 * `Domain`, posé par l'hôte exact. Un sous-domaine voisin ou une page en HTTP ne peut donc ni le
 * poser ni l'écraser, et l'application ne lit que ces noms-là. Le cookie de connexion passe alors à
 * `Path=/` (exigé par le préfixe) ; il reste à usage unique (effacé au retour, quel qu'il soit) et
 * de courte durée (10 minutes, échéance chiffrée). En HTTP (développement, tunnel SSH sur
 * `localhost`), le préfixe est impossible : noms simples, cookie de connexion limité au retour.
 */
export function cookieNames(secure: boolean): CookieNames {
  return secure
    ? { session: '__Host-pfe_session', login: '__Host-pfe_login', loginPath: '/' }
    : { session: 'pfe_session', login: 'pfe_login', loginPath: CALLBACK_PATH };
}

const SESSION_PURPOSE = 'session';
export const LOGIN_PURPOSE = 'login';
/** Caractères par cookie : sous les 4 096 octets (nom et attributs compris). */
const CHUNK_SIZE = 3_800;
/**
 * Morceaux effacés à chaque écriture au-delà de ceux écrits (une session réelle en fait 2) : une
 * réponse plus ancienne, arrivée avant, a pu poser un morceau que cette requête ignorait ; laissé en
 * place, il serait accolé à la session et la rendrait illisible.
 */
const CLEARED_CHUNKS = 8;
/** Le jeton d'accès est renouvelé quand il lui reste moins d'une minute. */
const REFRESH_MARGIN_MS = 60_000;

export interface CookieOptions {
  httpOnly: true;
  sameSite: 'lax';
  secure: boolean;
  path: string;
  maxAge: number;
}

/** Cookie à poser (ou à effacer : valeur vide, `maxAge` 0) sur une réponse. */
export interface CookieWrite {
  name: string;
  value: string;
  options: CookieOptions;
}

/**
 * Lecture des cookies d'une requête (`NextRequest.cookies`, `cookies()` de `next/headers`). Derrière
 * le proxy, `cookies()` contient aussi les cookies qu'il vient de poser, effacements compris : ceux-là
 * sont relus sans valeur (`undefined`), malgré le type déclaré par Next.
 */
export interface CookieSource {
  getAll(): { name: string; value?: string | undefined }[];
}

export const cookieOptions = (secure: boolean, maxAge: number, path = '/'): CookieOptions => ({
  httpOnly: true,
  sameSite: 'lax',
  secure,
  path,
  maxAge,
});

/** Indice du morceau de session nommé `name` (`<session>.<indice>`), pour le schéma courant. */
function chunkIndex(name: string, secure: boolean): number | undefined {
  const prefix = `${cookieNames(secure).session}.`;
  if (!name.startsWith(prefix)) return undefined;
  const index = name.slice(prefix.length);
  return /^\d{1,2}$/.test(index) ? Number(index) : undefined;
}

/** Noms des morceaux de session présents sur la requête (ceux du schéma courant). */
export function sessionCookieNames(cookies: CookieSource, secure: boolean): string[] {
  return cookies
    .getAll()
    .map((cookie) => cookie.name)
    .filter((name) => chunkIndex(name, secure) !== undefined);
}

/**
 * Session lue dans les cookies du schéma courant (`secure` : application servie en HTTPS, noms
 * `__Host-`), ou `null` si absente, incomplète, falsifiée ou échue. Un morceau vide ou sans valeur
 * est un morceau effacé : il ne compte pas. Sinon, la page rendue juste après un renouvellement par
 * le proxy accolerait au chiffré les morceaux 2 à 7 qu'il efface (« undefined »), ne lirait plus la
 * session et renverrait vers la connexion (N-9).
 */
export function readSession(
  cookies: CookieSource,
  key: Buffer,
  options: { secure: boolean; now?: number },
): Session | null {
  const now = options.now ?? Date.now();
  const chunks = new Map<number, string>();
  for (const { name, value } of cookies.getAll()) {
    const index = chunkIndex(name, options.secure);
    if (index !== undefined && typeof value === 'string' && value !== '') chunks.set(index, value);
  }
  let sealed = '';
  for (let index = 0; chunks.has(index); index += 1) sealed += chunks.get(index);
  const session = unseal<Session>(sealed, { key, purpose: SESSION_PURPOSE, now });
  return isSession(session) && session.expiresAt > now ? session : null;
}

function isSession(value: unknown): value is Session {
  if (typeof value !== 'object' || value === null) return false;
  const session = value as Partial<Session>;
  return (
    typeof session.accessToken === 'string' &&
    typeof session.refreshToken === 'string' &&
    typeof session.accessExpiresAt === 'number' &&
    typeof session.expiresAt === 'number'
  );
}

export function sessionFromTokens(tokens: TokenSet, now = Date.now(), previous?: Session): Session {
  return {
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    // Le rafraîchissement redonne un jeton d'identité ; sinon on garde le précédent.
    idToken: tokens.idToken ?? previous?.idToken,
    accessExpiresAt: now + tokens.expiresIn * 1000,
    expiresAt: now + tokens.refreshExpiresIn * 1000,
  };
}

/**
 * Cookies de la session : un morceau par cookie, puis l'effacement des morceaux suivants, jusqu'à
 * `CLEARED_CHUNKS` même s'ils ne sont pas sur la requête (réponses de requêtes simultanées), et de
 * tout autre morceau présent sur la requête (`existing`).
 */
export function sessionCookieWrites(
  session: Session,
  options: { key: Buffer; secure: boolean; existing: string[]; now?: number },
): CookieWrite[] {
  const now = options.now ?? Date.now();
  const maxAge = Math.max(1, Math.floor((session.expiresAt - now) / 1000));
  const sealed = seal(session, {
    key: options.key,
    purpose: SESSION_PURPOSE,
    maxAgeSeconds: maxAge,
    now,
  });
  const prefix = cookieNames(options.secure).session;
  const writes: CookieWrite[] = [];
  for (let start = 0, index = 0; start < sealed.length; start += CHUNK_SIZE, index += 1) {
    writes.push({
      name: `${prefix}.${index}`,
      value: sealed.slice(start, start + CHUNK_SIZE),
      options: cookieOptions(options.secure, maxAge),
    });
  }
  for (let index = writes.length; index < CLEARED_CHUNKS; index += 1) {
    writes.push(clearCookie(`${prefix}.${index}`, options.secure));
  }
  const handled = new Set(writes.map((write) => write.name));
  for (const name of options.existing) {
    if (!handled.has(name)) writes.push(clearCookie(name, options.secure));
  }
  return writes;
}

/** Efface la session (tous ses morceaux présents sur la requête). */
export const clearSessionCookies = (existing: string[], secure: boolean): CookieWrite[] =>
  existing.map((name) => clearCookie(name, secure));

export const clearCookie = (name: string, secure: boolean, path = '/'): CookieWrite => ({
  name,
  value: '',
  options: cookieOptions(secure, 0, path),
});

export const needsRefresh = (session: Session, now = Date.now()) =>
  session.accessExpiresAt - now < REFRESH_MARGIN_MS;

export type RefreshResult =
  | { status: 'ok'; session: Session }
  /** Keycloak refuse le jeton de rafraîchissement : la session est finie. */
  | { status: 'rejected' }
  /** Keycloak injoignable : on garde la session telle quelle. */
  | { status: 'unavailable' };

/**
 * Renouvellements en cours, par jeton de rafraîchissement. Gardés sur `globalThis` : le proxy et les
 * routes sont des paquets distincts du même processus, ils doivent partager la même table.
 */
const PENDING_REFRESHES = Symbol.for('@estin/pfe-web/pending-refreshes');

function pendingRefreshes(): Map<string, Promise<RefreshResult>> {
  const scope = globalThis as typeof globalThis & {
    [PENDING_REFRESHES]?: Map<string, Promise<RefreshResult>>;
  };
  scope[PENDING_REFRESHES] ??= new Map();
  return scope[PENDING_REFRESHES];
}

/**
 * Renouvelle la session. Les requêtes simultanées d'une même session (la page et ses appels d'API,
 * près de l'échéance) partagent un seul appel à Keycloak : avec la rotation des jetons de
 * rafraîchissement, le second appel serait refusé et fermerait la session. L'entrée est retirée dès
 * que l'appel est réglé.
 */
export function refreshSession(
  session: Session,
  config: WebConfig,
  fetchImpl: typeof fetch = fetch,
  now = Date.now(),
): Promise<RefreshResult> {
  const pending = pendingRefreshes();
  const inFlight = pending.get(session.refreshToken);
  if (inFlight) return inFlight;
  const refresh = refreshTokens(config, session.refreshToken, fetchImpl)
    .then((result): RefreshResult =>
      result.status === 'ok'
        ? { status: 'ok', session: sessionFromTokens(result.tokens, now, session) }
        : result,
    )
    .finally(() => pending.delete(session.refreshToken));
  pending.set(session.refreshToken, refresh);
  return refresh;
}

/** Applique des cookies à une réponse (`NextResponse.cookies`). */
export function applyCookieWrites(
  target: { set(name: string, value: string, options: CookieOptions): unknown },
  writes: CookieWrite[],
): void {
  for (const write of writes) target.set(write.name, write.value, write.options);
}
