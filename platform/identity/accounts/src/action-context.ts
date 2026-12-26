import type { AuthenticatedUser } from '@estin/identity-core';

/** Contexte d'une action : l'auteur authentifié, la requête et le jeton à relayer si besoin. */
export interface ActionContext {
  actor: AuthenticatedUser;
  requestId?: string;
  /** Jeton Bearer de l'appelant, relayé aux appels serveur vers P2. Jamais journalisé. */
  accessToken?: string;
}
