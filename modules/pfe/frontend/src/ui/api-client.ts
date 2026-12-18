/**
 * Corps de toute réponse d'erreur de l'API (`{ code, message, detail }`, format commun de la
 * plateforme, `@estin/shell-errors`). Le client s'appuie sur `code`, jamais sur le message.
 */
export interface ApiErrorBody {
  code: string;
  /** Message en français, affichable à l'utilisateur. */
  message: string;
  /** Informations complémentaires, dont la forme dépend du code (`fields` de VALIDATION_FAILED…). */
  detail?: unknown;
}

/** Vrai si la valeur a la forme d'une erreur de l'API. */
export function isApiErrorBody(value: unknown): value is ApiErrorBody {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as ApiErrorBody).code === 'string' &&
    typeof (value as ApiErrorBody).message === 'string'
  );
}

/** Erreur d'API au format commun, levée par `apiRequest`, `apiGet` et `apiSend`. */
export class ApiClientError extends Error {
  readonly code: string;
  readonly status: number;
  readonly detail: ApiErrorBody['detail'];

  constructor(status: number, body: ApiErrorBody) {
    super(body.message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = body.code;
    this.detail = body.detail;
  }
}

/** Refus de l'API pour un jeton absent, invalide ou expiré : la session de l'application est finie. */
const SESSION_EXPIRED_CODES = new Set([
  'AUTH_TOKEN_MISSING',
  'AUTH_TOKEN_INVALID',
  'AUTH_TOKEN_EXPIRED',
]);

/** Réaction à une session finie : reçoit l'adresse de la page de connexion. */
export type SessionExpiredHandler = (loginUrl: string) => void;

const openLoginPage: SessionExpiredHandler = (loginUrl) => window.location.assign(loginUrl);
let sessionExpiredHandler: SessionExpiredHandler = openLoginPage;

/**
 * Remplace la réaction à une session finie (tests) ; `null` rétablit celle par défaut, qui ouvre la
 * page de connexion.
 */
export function setSessionExpiredHandler(handler: SessionExpiredHandler | null): void {
  sessionExpiredHandler = handler ?? openLoginPage;
}

/** `/connexion?returnTo=<page /pfe courante, avec sa requête>`, ou `/connexion` hors de `/pfe`. */
export function loginUrlFor(location: { pathname: string; search: string }): string {
  const { pathname, search } = location;
  if (pathname !== '/pfe' && !pathname.startsWith('/pfe/')) return '/connexion';
  return `/connexion?${new URLSearchParams({ returnTo: `${pathname}${search}` })}`;
}

/**
 * Session expirée en cours de route (401 `AUTH_TOKEN_*`, jeton refusé par l'API) : dans le
 * navigateur, ouvre la page de connexion, qui ramènera à la page courante. L'erreur est levée quand
 * même par l'appelant (la page affiche son état d'erreur le temps du changement de page).
 */
export function redirectIfSessionExpired(error: ApiClientError): void {
  if (error.status !== 401 || !SESSION_EXPIRED_CODES.has(error.code)) return;
  if (typeof window === 'undefined') return;
  sessionExpiredHandler(loginUrlFor(window.location));
}

/**
 * Appel d'API depuis une page, sur la même origine que l'application (`/api/v1/…`) : l'application
 * web relaie l'appel vers l'API et y ajoute le jeton d'accès ; les pages n'ont pas à le gérer. Une
 * session expirée renvoie vers la connexion (`redirectIfSessionExpired`).
 */
export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!path.startsWith('/api/')) {
    throw new Error(`Chemin d'API attendu (/api/v1/…), reçu\u00a0: ${path}`);
  }
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (init.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let response: Response;
  try {
    response = await fetch(path, { ...init, headers });
  } catch {
    throw new ApiClientError(0, {
      code: 'SERVICE_UNAVAILABLE',
      message: 'Le serveur est injoignable. Vérifiez votre connexion et réessayez.',
      detail: null,
    });
  }

  const body: unknown =
    response.status === 204 ? undefined : await response.json().catch(() => undefined);
  if (!response.ok) {
    const error = new ApiClientError(
      response.status,
      isApiErrorBody(body)
        ? body
        : { code: 'INTERNAL_ERROR', message: 'Réponse inattendue du serveur.', detail: null },
    );
    redirectIfSessionExpired(error);
    throw error;
  }
  return body as T;
}

export const apiGet = <T>(path: string) => apiRequest<T>(path);

export const apiSend = <T>(
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown,
) => apiRequest<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
