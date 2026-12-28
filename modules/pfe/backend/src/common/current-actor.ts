import type { AuthenticatedUser, PlatformRole } from '@estin/identity-auth';

/**
 * Acteur d'une opération, tel que les services du module le reçoivent : l'identifiant du référentiel
 * (`etu-…`, `ens-…`, `adm-…`), les rôles et le département du jeton. Ni nom ni courriel : le module
 * ne stocke que des identifiants ; les noms s'affichent via le référentiel (ReferentielClient).
 *
 * Dans un contrôleur : `list(@CurrentUser() user: AuthenticatedUser) { return this.service.list(toActor(user)); }`
 */
export type Actor = {
  personId: string;
  roles: readonly PlatformRole[];
  departmentId: string | null;
};

export function toActor(user: AuthenticatedUser): Actor {
  return { personId: user.personId, roles: user.roles, departmentId: user.departmentId };
}

const hasRole = (actor: Actor, ...roles: PlatformRole[]): boolean =>
  roles.some((role) => actor.roles.includes(role));

export function isStudent(actor: Actor): boolean {
  return hasRole(actor, 'student');
}

/** Enseignant ou chef de département (un chef de département est aussi enseignant). */
export function isTeacher(actor: Actor): boolean {
  return hasRole(actor, 'teacher', 'department-head');
}

export function isAdministration(actor: Actor): boolean {
  return hasRole(actor, 'administration');
}
