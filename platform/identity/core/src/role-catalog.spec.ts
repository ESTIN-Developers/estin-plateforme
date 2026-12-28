import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  PLATFORM_ROLES,
  ROLE_LABELS,
  canonicalRoles,
  effectivePermissions,
  getRoleCatalog,
} from './index.js';

describe('catalogue des rôles et permissions (A1-03)', () => {
  it('couvre exactement les quatre rôles du contrat, dans un ordre stable', () => {
    expect(getRoleCatalog().map((role) => role.code)).toEqual([...PLATFORM_ROLES]);
    for (const role of getRoleCatalog()) {
      expect(role.label).toBe(ROLE_LABELS[role.code]);
      expect(role.description.length).toBeGreaterThan(10);
      expect(role.permissions.length).toBeGreaterThan(0);
      for (const permission of role.permissions) {
        expect(permission.code).toMatch(/^[a-z0-9-]+:[a-z0-9-]+:[a-z0-9-]+$/);
        expect(['all', 'department', 'self']).toContain(permission.scope);
      }
    }
  });

  it('reste identique au contrat machine publié contracts/roles.json', () => {
    const publishedPath = fileURLToPath(new URL('../../contracts/roles.json', import.meta.url));
    const published = JSON.parse(readFileSync(publishedPath, 'utf8')) as {
      roles: unknown;
    };
    expect(published.roles).toEqual(getRoleCatalog());
  });

  it('normalise les rôles sans doublon et déduit les permissions', () => {
    expect(canonicalRoles(['department-head', 'student', 'student'])).toEqual([
      'student',
      'department-head',
    ]);
    const permissions = effectivePermissions(['teacher', 'department-head']);
    expect(permissions).toContainEqual({
      code: 'identity:role-assignments:read',
      scope: 'department',
    });
    expect(permissions).toContainEqual({ code: 'core-data:students:read', scope: 'all' });
    expect(permissions).not.toContainEqual(
      expect.objectContaining({ code: 'identity:role-assignments:write' }),
    );
    expect(permissions.filter((p) => p.code === 'core-data:files:upload')).toEqual([
      { code: 'core-data:files:upload', scope: 'self' },
    ]);
  });
});
