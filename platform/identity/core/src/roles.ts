/**
 * Rôles applicatifs portés par le claim `roles` du jeton
 * (voir platform/identity/docs/roles-et-permissions.md).
 */
export const PLATFORM_ROLES = ['student', 'teacher', 'administration', 'department-head'] as const;

export type PlatformRole = (typeof PLATFORM_ROLES)[number];

export function isPlatformRole(value: unknown): value is PlatformRole {
  return typeof value === 'string' && (PLATFORM_ROLES as readonly string[]).includes(value);
}

/**
 * Rôles autorisés à gérer les comptes (A1-02) : API `/api/v1/identity/accounts` et pages
 * `/administration/*` de la coque. Liste provisoire : un rôle d'administration dédié viendra avec
 * la matrice des rôles (A1-03) — ne changer que cette constante.
 */
export const ACCOUNT_MANAGER_ROLES = ['administration'] as const satisfies readonly PlatformRole[];

/** Libellés affichés (interface en français). */
export const ROLE_LABELS: Record<PlatformRole, string> = {
  student: 'Étudiant',
  teacher: 'Enseignant',
  administration: 'Administration',
  'department-head': 'Chef de département',
};
