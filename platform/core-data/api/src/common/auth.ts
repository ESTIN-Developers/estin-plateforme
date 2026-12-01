import type { Student } from '@estin/core-data-contracts';
import type { AuthenticatedUser, PlatformRole } from '@estin/identity-auth';
import { forbidden } from './errors.js';

/** Tous les rôles de P1, pour les ressources lisibles par tout compte authentifié. */
export const ALL_ROLES = [
  'student',
  'teacher',
  'administration',
  'department-head',
] as const satisfies readonly PlatformRole[];

/** Rôles qui lisent toutes les fiches étudiants (la portée « soi » ne s'applique qu'aux étudiants). */
export const STAFF_ROLES = [
  'teacher',
  'administration',
  'department-head',
] as const satisfies readonly PlatformRole[];

/** Seul rôle qui reçoit `birthDate` et `birthPlace` pour un autre étudiant que lui-même. */
const PRIVILEGED_ROLES: readonly PlatformRole[] = ['administration'];

export function hasAnyRole(
  user: AuthenticatedUser,
  roles: readonly PlatformRole[],
): boolean {
  return roles.some((role) => user.roles.includes(role));
}

/**
 * Minimisation (loi 18-07) : date et lieu de naissance réservés à `administration` et à
 * l'étudiant lui-même. Les champs sont **absents** de la réponse, jamais `null`.
 */
export function canReadSensitiveFields(user: AuthenticatedUser, studentId: string): boolean {
  return hasAnyRole(user, PRIVILEGED_ROLES) || user.personId === studentId;
}

/**
 * Portée « soi » : un étudiant ne lit que sa fiche ; un membre du personnel lit toutes les fiches.
 * Lève `403 AUTH_FORBIDDEN` avec les rôles qui auraient autorisé l'accès.
 */
export function assertStudentReadScope(user: AuthenticatedUser, studentId: string): void {
  if (!hasAnyRole(user, STAFF_ROLES) && user.personId !== studentId) {
    forbidden(STAFF_ROLES);
  }
}

/**
 * Retire `birthDate` et `birthPlace` de la fiche quand l'appelant n'y a pas droit.
 * Les clés sont **supprimées** (pas mises à `null`) : le contrat et la loi 18-07 l'exigent.
 */
export function projectStudent(student: Student, user: AuthenticatedUser): Student {
  if (canReadSensitiveFields(user, student.id)) {
    return student;
  }
  const projected = { ...student };
  delete projected.birthDate;
  delete projected.birthPlace;
  return projected;
}
