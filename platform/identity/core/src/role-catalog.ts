import { PLATFORM_ROLES, ROLE_LABELS, type PlatformRole } from './roles.js';

/** Portée d'une permission, telle que définie dans `docs/roles-et-permissions.md`. */
export type PermissionScope = 'all' | 'department' | 'self';

export interface RolePermission {
  /** Permission documentée `<module>:<ressource>:<action>`. */
  code: string;
  scope: PermissionScope;
}

export interface RoleDefinition {
  code: PlatformRole;
  label: string;
  description: string;
  permissions: readonly RolePermission[];
}

const COMMON_READ_PERMISSIONS: readonly RolePermission[] = [
  { code: 'core-data:teachers:read', scope: 'all' },
  { code: 'core-data:departments:read', scope: 'all' },
  { code: 'core-data:promotions:read', scope: 'all' },
  { code: 'core-data:academic-years:read', scope: 'all' },
  { code: 'core-data:rooms:read', scope: 'all' },
];

/**
 * Catalogue unique des rôles et des permissions qui en découlent (A1-03).
 * Les permissions ne sont pas stockées sur le compte ni portées par le jeton : elles sont
 * déduites des rôles ci-dessous. Copie publiée : `contracts/roles.json` (vérifiée par un test).
 */
export const ROLE_CATALOG: readonly RoleDefinition[] = [
  {
    code: 'student',
    label: ROLE_LABELS.student,
    description: 'Personne inscrite à l’ESTIN : accès à ses propres données.',
    permissions: [
      { code: 'identity:me:read', scope: 'self' },
      { code: 'core-data:students:read', scope: 'self' },
      ...COMMON_READ_PERMISSIONS,
      { code: 'core-data:notifications:read', scope: 'self' },
      { code: 'core-data:files:upload', scope: 'self' },
      { code: 'core-data:files:read', scope: 'self' },
    ],
  },
  {
    code: 'teacher',
    label: ROLE_LABELS.teacher,
    description: 'Enseignant : lecture des étudiants et envoi de notifications.',
    permissions: [
      { code: 'identity:me:read', scope: 'self' },
      { code: 'core-data:students:read', scope: 'all' },
      ...COMMON_READ_PERMISSIONS,
      { code: 'core-data:notifications:read', scope: 'self' },
      { code: 'core-data:notifications:send', scope: 'all' },
      { code: 'core-data:files:upload', scope: 'self' },
      { code: 'core-data:files:read', scope: 'self' },
    ],
  },
  {
    code: 'administration',
    label: ROLE_LABELS.administration,
    description: 'Personnel administratif : gestion du référentiel et des comptes.',
    permissions: [
      { code: 'identity:me:read', scope: 'self' },
      { code: 'identity:role-assignments:read', scope: 'all' },
      { code: 'identity:role-assignments:write', scope: 'all' },
      { code: 'core-data:students:read', scope: 'all' },
      { code: 'core-data:students:write', scope: 'all' },
      ...COMMON_READ_PERMISSIONS,
      { code: 'core-data:teachers:write', scope: 'all' },
      { code: 'core-data:departments:write', scope: 'all' },
      { code: 'core-data:promotions:write', scope: 'all' },
      { code: 'core-data:academic-years:write', scope: 'all' },
      { code: 'core-data:rooms:write', scope: 'all' },
      { code: 'core-data:notifications:read', scope: 'self' },
      { code: 'core-data:notifications:send', scope: 'all' },
      { code: 'core-data:files:upload', scope: 'all' },
      { code: 'core-data:files:read', scope: 'all' },
    ],
  },
  {
    code: 'department-head',
    label: ROLE_LABELS['department-head'],
    description: 'Enseignant responsable d’un département : portée limitée à son département.',
    permissions: [
      { code: 'identity:me:read', scope: 'self' },
      { code: 'identity:role-assignments:read', scope: 'department' },
      { code: 'core-data:students:read', scope: 'all' },
      ...COMMON_READ_PERMISSIONS,
      { code: 'core-data:promotions:write', scope: 'department' },
      { code: 'core-data:notifications:read', scope: 'self' },
      { code: 'core-data:notifications:send', scope: 'all' },
      { code: 'core-data:files:upload', scope: 'self' },
      { code: 'core-data:files:read', scope: 'department' },
    ],
  },
];

/** Ordre canonique d'une liste de rôles : celui de `PLATFORM_ROLES`, sans doublon. */
export function canonicalRoles(roles: readonly PlatformRole[]): PlatformRole[] {
  const wanted = new Set(roles);
  return PLATFORM_ROLES.filter((role) => wanted.has(role));
}

/** Catalogue complet, dans l'ordre canonique des rôles. */
export function getRoleCatalog(): readonly RoleDefinition[] {
  return PLATFORM_ROLES.map((code) => {
    const definition = ROLE_CATALOG.find((item) => item.code === code);
    if (!definition) {
      throw new Error(`Rôle absent du catalogue : ${code}`);
    }
    return definition;
  });
}

/** Permissions effectives d'un ensemble de rôles, dédupliquées et dans un ordre stable. */
export function effectivePermissions(roles: readonly PlatformRole[]): RolePermission[] {
  const seen = new Map<string, PermissionScope>();
  const scopeRank: Record<PermissionScope, number> = { self: 0, department: 1, all: 2 };
  for (const role of canonicalRoles(roles)) {
    const definition = ROLE_CATALOG.find((item) => item.code === role);
    for (const permission of definition?.permissions ?? []) {
      const current = seen.get(permission.code);
      if (!current || scopeRank[permission.scope] > scopeRank[current]) {
        seen.set(permission.code, permission.scope);
      }
    }
  }
  return [...seen.entries()].map(([code, scope]) => ({ code, scope }));
}
