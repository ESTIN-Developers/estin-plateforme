/**
 * Configuration de l'application web, lue dans l'environnement à chaque appel (pas de valeur figée
 * au chargement : `next build` ne connaît pas l'environnement d'exécution).
 *
 * - `IDENTITY_ISSUER_URL` : émetteur Keycloak vu par le navigateur (page de connexion, déconnexion) ;
 * - `IDENTITY_INTERNAL_URL` : le même, vu par le serveur (échange du code, rafraîchissement) ;
 * - `PFE_API_URL` : API PFE autonome (`pnpm --filter @estin/pfe-backend start`) ;
 * - `PFE_WEB_ORIGIN` : adresse publique de l'application (`https://…` derrière un relais), sinon
 *   celle de la requête ;
 * - `PFE_WEB_SESSION_SECRET` : secret de chiffrement des cookies (voir `sessionSecret`).
 */
export interface WebConfig {
  issuerUrl: string;
  internalUrl: string;
  apiUrl: string;
  /** Client public de P1 (code d'autorisation + PKCE S256). */
  clientId: string;
  origin: string | undefined;
}

type Env = Record<string, string | undefined>;

const withoutTrailingSlash = (url: string) => url.trim().replace(/\/+$/, '');

export function webConfig(env: Env = process.env): WebConfig {
  const issuerUrl = withoutTrailingSlash(
    env['IDENTITY_ISSUER_URL'] || 'http://localhost:8080/realms/estin',
  );
  return {
    issuerUrl,
    internalUrl: withoutTrailingSlash(env['IDENTITY_INTERNAL_URL'] || issuerUrl),
    apiUrl: withoutTrailingSlash(env['PFE_API_URL'] || 'http://localhost:3333'),
    clientId: 'estin-shell',
    origin: env['PFE_WEB_ORIGIN'] ? withoutTrailingSlash(env['PFE_WEB_ORIGIN']) : undefined,
  };
}

/** Origine publique de l'application : `PFE_WEB_ORIGIN`, sinon celle de la requête. */
export function appOrigin(request: { nextUrl: URL }, config: WebConfig): string {
  return config.origin ?? request.nextUrl.origin;
}

/** Cookies `Secure` (et préfixés `__Host-`) dès que l'application est servie en HTTPS. */
export const isSecureOrigin = (origin: string) => origin.startsWith('https://');

/**
 * Même décision pour un composant serveur, qui n'a que les en-têtes : `PFE_WEB_ORIGIN`, sinon le
 * schéma d'où Next tire l'origine de `request.nextUrl` (`x-forwarded-proto`, posé par le relais ou
 * par Next d'après la connexion).
 */
export function isSecureRequest(
  headers: { get(name: string): string | null },
  config: WebConfig,
): boolean {
  if (config.origin) return isSecureOrigin(config.origin);
  return headers.get('x-forwarded-proto')?.includes('https') ?? false;
}

/** Hôtes de la machine elle-même : HTTP admis en production (tunnel SSH vers `next start`). */
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1']);

export interface StartupProblem {
  /** `error` : démarrage refusé ; `warning` : signalé, le serveur démarre. */
  level: 'error' | 'warning';
  message: string;
}

/**
 * `PFE_WEB_ORIGIN` en production : obligatoire, une origine seule (`https://hôte[:port]`). Elle fait
 * l'adresse de retour de Keycloak, la comparaison `Origin` des écritures et les cookies `Secure`
 * `__Host-` ; sans elle, l'origine vue par Next derrière le relais est en `http://`. Seule exception,
 * avec un avertissement : `http://localhost:<port>` ou `http://127.0.0.1:<port>` (essai par tunnel
 * SSH, cookies sans `Secure`). Rien à vérifier hors production.
 */
export function webOriginCheck(env: Env = process.env): StartupProblem | null {
  if (env['NODE_ENV'] !== 'production') return null;
  const value = env['PFE_WEB_ORIGIN']?.trim();
  if (!value) {
    return {
      level: 'error',
      message:
        "PFE_WEB_ORIGIN est obligatoire en production : adresse publique de l'application " +
        '(par exemple https://pfe.estin.dz).',
    };
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { level: 'error', message: `PFE_WEB_ORIGIN n'est pas une adresse : « ${value} ».` };
  }
  if (url.origin !== withoutTrailingSlash(value)) {
    return {
      level: 'error',
      message: `PFE_WEB_ORIGIN doit être une origine seule, sans chemin ni requête : « ${value} ».`,
    };
  }
  if (url.protocol === 'https:') return null;
  if (url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname)) {
    return {
      level: 'warning',
      message:
        `PFE_WEB_ORIGIN est en HTTP (${url.origin}) : admis pour un essai sur la machine elle-même ` +
        '(tunnel SSH), cookies sans Secure. Servir en https:// pour un vrai déploiement.',
    };
  }
  return {
    level: 'error',
    message:
      `PFE_WEB_ORIGIN doit être en https:// en production (reçu « ${value} ») : ` +
      'sans HTTPS, les cookies de session circulent en clair.',
  };
}

/** Secret de développement : connu de tous, refusé en production. */
const DEV_SESSION_SECRET = 'pfe-web-secret-de-developpement-a-ne-jamais-utiliser-en-production';
const MIN_SECRET_LENGTH = 32;
let devSecretAnnounced = false;

/**
 * Secret de chiffrement des cookies de session. Obligatoire en production (au moins 32 caractères,
 * par exemple `openssl rand -base64 48`) ; en développement, un secret par défaut, signalé une fois.
 */
export function sessionSecret(env: Env = process.env): string {
  const secret = env['PFE_WEB_SESSION_SECRET'];
  if (secret) {
    if (secret.length < MIN_SECRET_LENGTH) {
      throw new Error(
        `PFE_WEB_SESSION_SECRET est trop court : au moins ${MIN_SECRET_LENGTH} caractères aléatoires.`,
      );
    }
    return secret;
  }
  if (env['NODE_ENV'] === 'production') {
    throw new Error(
      'PFE_WEB_SESSION_SECRET est obligatoire en production (au moins 32 caractères aléatoires, ' +
        'par exemple `openssl rand -base64 48`) : sans lui, les cookies de session ne sont pas protégés.',
    );
  }
  if (!devSecretAnnounced) {
    devSecretAnnounced = true;
    console.warn(
      '[pfe-web] PFE_WEB_SESSION_SECRET absent : secret de développement par défaut. ' +
        'Ne jamais déployer ainsi.',
    );
  }
  return DEV_SESSION_SECRET;
}
