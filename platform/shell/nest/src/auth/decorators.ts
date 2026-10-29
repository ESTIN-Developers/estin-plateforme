import { SetMetadata } from '@nestjs/common';

/*
 * PROVISOIRE — en attendant `@estin/identity-auth` (P1).
 * Mêmes noms et même sens que les décorateurs annoncés par P1 (routes-passerelle.md) :
 * à la livraison de P1, seul le chemin d'import change (voir docs/notes-de-version.md).
 */

export const IS_PUBLIC_KEY = 'estin:public';
export const ROLES_KEY = 'estin:roles';

/** Rôles de la plateforme (format du JWT de P1). */
export type PlatformRole = 'student' | 'teacher' | 'administration' | 'department-head';

/** Route accessible sans jeton. Réservé aux sondes de santé ; toute PR qui l'ajoute est relue par P1. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/** Rôles autorisés sur la route. Sans `@Roles(...)` ni `@Public()`, la route est fermée. */
export const Roles = (...roles: [PlatformRole, ...PlatformRole[]]) => {
  if (roles.length === 0) {
    throw new Error('@Roles() exige au moins un rôle.');
  }
  return SetMetadata(ROLES_KEY, roles);
};
