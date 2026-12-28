import { ApiClientError, apiRequest as shellRequest } from '@estin/shell-ui';

export { ApiClientError };

/** Refus de l'API pour un jeton absent, invalide ou expiré : la session de la coque est finie. */
const SESSION_EXPIRED_CODES = new Set([
  'AUTH_TOKEN_MISSING',
  'AUTH_TOKEN_INVALID',
  'AUTH_TOKEN_EXPIRED',
]);

/** Réaction à une session finie : reçoit l'adresse de la page de connexion. */
export type SessionExpiredHandler = (loginUrl: string) => void;

const openLoginPage: SessionExpiredHandler = (loginUrl) => window.location.assign(loginUrl);
let sessionExpiredHandler: SessionExpiredHandler = openLoginPage;

/** Remplace la réaction à une session finie (tests) ; `null` rétablit celle par défaut. */
export function setSessionExpiredHandler(handler: SessionExpiredHandler | null): void {
  sessionExpiredHandler = handler ?? openLoginPage;
}

/** Page de connexion de la coque : `/connexion?retour=<page /pfe courante, avec sa requête>`. */
export function loginUrlFor(location: { pathname: string; search: string }): string {
  const { pathname, search } = location;
  if (pathname !== '/pfe' && !pathname.startsWith('/pfe/')) return '/connexion';
  return `/connexion?${new URLSearchParams({ retour: `${pathname}${search}` })}`;
}

/**
 * Session expirée en cours de route (401 `AUTH_TOKEN_*`) : ouvre la page de connexion, qui ramènera
 * à la page courante. L'erreur est levée quand même par l'appelant.
 */
export function redirectIfSessionExpired(error: ApiClientError): void {
  if (error.status !== 401 || !SESSION_EXPIRED_CODES.has(error.code)) return;
  if (typeof window === 'undefined') return;
  sessionExpiredHandler(loginUrlFor(window.location));
}

/** `apiRequest` de la coque ; une session expirée renvoie vers la connexion. */
export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  try {
    return await shellRequest<T>(path, init);
  } catch (error) {
    if (error instanceof ApiClientError) redirectIfSessionExpired(error);
    throw error;
  }
}

export const apiGet = <T>(path: string) => apiRequest<T>(path);

export const apiSend = <T>(
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown,
) => apiRequest<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
