import type { PlatformRole } from './roles.js';

/**
 * Utilisateur courant, construit à partir des claims contractuels du jeton
 * (voir platform/identity/docs/format-jwt.md). Disponible via `@CurrentUser()`.
 */
export interface AuthenticatedUser {
  /** Identifiant de la personne (`etu-0083`, `ens-0009`…), identique à celui du référentiel P2. */
  personId: string;
  /** Rôles applicatifs ; vide si la personne n'en a aucun. Les valeurs inconnues sont ignorées. */
  roles: readonly PlatformRole[];
  /** Département de rattachement (`dep-0002`…), `null` pour l'administration. */
  departmentId: string | null;
  /** Identifiant de connexion (égal à `personId`). */
  username: string;
  /** Nom complet, pour l'affichage uniquement. */
  name: string;
  /** Adresse électronique, pour l'affichage uniquement. */
  email: string | null;
}

/** Vrai si l'utilisateur a au moins un des rôles donnés. */
export function hasAnyRole(user: AuthenticatedUser, ...roles: PlatformRole[]): boolean {
  return roles.some((role) => user.roles.includes(role));
}
