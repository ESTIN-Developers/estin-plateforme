import type { PlatformRole } from '@estin/identity-core';

/** Défini dans `@estin/identity-core` (partagé avec la coque), réexporté ici. */
export { ACCOUNT_MANAGER_ROLES } from '@estin/identity-core';

/**
 * Rôle « principal » attribuable à la création ou à la modification d'un compte.
 * Liste provisoire à un seul rôle (A1-02) ; la gestion complète des rôles relève d'A1-03.
 * `department-head` n'est pas attribuable ici : il est conservé tel quel lors d'un changement de rôle.
 */
export const ASSIGNABLE_ROLES = [
  'student',
  'teacher',
  'administration',
] as const satisfies readonly PlatformRole[];

export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

export function isAssignableRole(value: unknown): value is AssignableRole {
  return typeof value === 'string' && (ASSIGNABLE_ROLES as readonly string[]).includes(value);
}

/** Identifiant d'une personne pouvant recevoir un compte (référentiel P2 ou personnel `adm-`). */
export const ACCOUNT_PERSON_ID_PATTERN = /^(etu|ens|adm)-[0-9]{4}$/;

/** Compte tel que l'expose l'API `/api/v1/identity/accounts`. */
export interface Account {
  /** Identifiant de la personne (`etu-0083`) : clé du compte dans l'API, égal au claim `person_id`. */
  personId: string;
  firstName: string;
  lastName: string;
  /** Adresse de connexion, toujours `@estin.dz`. */
  email: string;
  /** Rôle principal (`student`, `teacher`, `administration`) ou `null` si aucun. */
  role: AssignableRole | null;
  /** Tous les rôles applicatifs du compte (ex. `teacher` + `department-head`). */
  roles: PlatformRole[];
  departmentId: string | null;
  /** `false` : compte désactivé, connexion refusée. */
  enabled: boolean;
  /** Vrai tant que le mot de passe provisoire n'a pas été changé. */
  passwordChangeRequired: boolean;
  /** Date de création (ISO 8601), si connue. */
  createdAt: string | null;
}

/** Rôle principal déduit de la liste des rôles. */
export function primaryRole(roles: readonly string[]): AssignableRole | null {
  return (
    (['administration', 'teacher', 'student'] as const).find((role) => roles.includes(role)) ?? null
  );
}

export interface AccountPage {
  items: Account[];
  page: number;
  pageSize: number;
  total: number;
}
