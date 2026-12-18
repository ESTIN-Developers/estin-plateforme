import { DEFAULT_RETURN_TO, safeReturnTo } from '../auth/return-to';

/**
 * En-tête de requête posé par le proxy sur chaque page `/pfe` (chemin et requête demandés, toujours
 * réécrit : jamais la valeur envoyée par le navigateur). La mise en page ne connaît pas l'adresse
 * demandée autrement.
 */
export const REQUESTED_PATH_HEADER = 'x-pfe-requested-path';

/**
 * Connexion, puis retour à la page demandée (N-10) : seulement une page du module (`safeReturnTo`,
 * même règle que la connexion), sinon l'accueil du module.
 */
export function loginPath(requested: string | null | undefined): string {
  const returnTo = safeReturnTo(requested) ?? DEFAULT_RETURN_TO;
  return `/connexion?returnTo=${encodeURIComponent(returnTo)}`;
}
