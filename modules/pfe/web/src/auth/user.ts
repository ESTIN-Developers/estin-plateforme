import { decodeJwtPayload } from './oidc';
import type { Session } from './session';

/**
 * Personne connectée, lue dans le jeton d'accès (claims de P1 : `person_id`, `roles`, `name`…).
 * Sert à l'affichage (nom, rôle, menu) ; les droits sont vérifiés par l'API à chaque appel.
 */
export interface SessionUser {
  personId: string;
  name: string;
  roles: string[];
}

/** Espace affiché : même ordre que le tableau de bord de l'API (rôle le plus élevé). */
export type SpaceKind = 'student' | 'teacher' | 'administration';

export function userOf(session: Session): SessionUser {
  const claims = decodeJwtPayload(session.accessToken) ?? decodeJwtPayload(session.idToken) ?? {};
  const text = (key: string) => {
    const value = claims[key];
    return typeof value === 'string' && value.trim() ? value.trim() : undefined;
  };
  const fullName = [text('given_name'), text('family_name')].filter(Boolean).join(' ');
  const roles = Array.isArray(claims['roles'])
    ? claims['roles'].filter((role): role is string => typeof role === 'string')
    : [];
  return {
    personId: text('person_id') ?? '',
    name: text('name') ?? (fullName || text('preferred_username')) ?? 'Compte ESTIN',
    roles,
  };
}

/** Administration (scolarité) > enseignant ou chef de département > étudiant ; `null` sans rôle PFE. */
export function spaceOf(roles: readonly string[]): SpaceKind | null {
  if (roles.includes('administration')) return 'administration';
  if (roles.includes('teacher') || roles.includes('department-head')) return 'teacher';
  if (roles.includes('student')) return 'student';
  return null;
}

/** Libellé du menu de gauche (ancienne application : `LIBELLE_ESPACE`). */
export const SPACE_LABEL: Record<SpaceKind, string> = {
  student: 'Espace étudiant',
  teacher: 'Espace enseignant',
  administration: 'Administration',
};

/** Rôle affiché dans le menu du compte (ancienne application : `LIBELLE_ROLE`). */
export function roleLabel(roles: readonly string[]): string | undefined {
  if (roles.includes('administration')) return 'scolarité';
  if (roles.includes('department-head')) return 'chef de département';
  if (roles.includes('teacher')) return 'enseignant';
  if (roles.includes('student')) return 'étudiant';
  return undefined;
}
