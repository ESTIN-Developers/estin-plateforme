import { SetMetadata, createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { AuthenticatedUser } from './authenticated-user.js';
import type { PlatformRole } from './roles.js';

/*
 * Clés de métadonnées identiques à celles des décorateurs provisoires de `@estin/shell-nest` :
 * une route annotée avec l'une ou l'autre version est traitée de la même façon par le guard.
 */
export const IS_PUBLIC_KEY = 'estin:public';
export const ROLES_KEY = 'estin:roles';
export const AUTHENTICATED_KEY = 'estin:authenticated';

/** Route accessible sans jeton. Réservé aux sondes de santé ; toute PR qui l'ajoute est relue par P1. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/**
 * Rôles autorisés sur la route (ou sur tout le contrôleur). Il suffit d'en avoir un.
 * Sans `@Roles(...)`, `@Authenticated()` ni `@Public()`, la route est fermée (403).
 * Une annotation sur la méthode remplace celle du contrôleur.
 */
export const Roles = (...roles: [PlatformRole, ...PlatformRole[]]) => {
  if (roles.length === 0) {
    throw new Error('@Roles() exige au moins un rôle.');
  }
  return SetMetadata(ROLES_KEY, roles);
};

/**
 * Tout jeton valide, même sans rôle. Réservé aux routes qui ne concernent que l'utilisateur
 * lui-même (ex. `GET /api/v1/identity/me`) ; à justifier en revue.
 */
export const Authenticated = () => SetMetadata(AUTHENTICATED_KEY, true);

/** Injecte l'utilisateur courant dans un paramètre de méthode. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedUser => {
    const user = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>().user;
    if (!user) {
      throw new Error('@CurrentUser() utilisé sur une route sans jeton vérifié (route @Public ?).');
    }
    return user;
  },
);
