import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { canLitan, mapEstinRolesToLitanRole } from './litan-access.service.js';
import { parseOrThrow, parsePagination } from './errors.js';

describe('LitanAccess — rôles et permissions', () => {
  it('mappe les rôles ESTIN (P1) vers les rôles LITAN attendus', () => {
    expect(mapEstinRolesToLitanRole(['administration'])).toBe('ADMIN');
    expect(mapEstinRolesToLitanRole(['teacher', 'department-head'])).toBe('TEAM_LEAD');
    expect(mapEstinRolesToLitanRole(['teacher'])).toBe('MEMBER');
    expect(mapEstinRolesToLitanRole(['student'])).toBe('ASSOCIATE');
    expect(mapEstinRolesToLitanRole([])).toBe('GUEST');
  });

  it('applique la matrice RBAC LITAN', () => {
    expect(canLitan('ADMIN', 'equipment:write')).toBe(true);
    expect(canLitan('TEAM_LEAD', 'loan:validate')).toBe(true);
    expect(canLitan('TEAM_LEAD', 'equipment:write')).toBe(false);
    expect(canLitan('MEMBER', 'loan:request')).toBe(true);
    expect(canLitan('MEMBER', 'loan:validate')).toBe(false);
    expect(canLitan('GUEST', 'equipment:read')).toBe(true);
    expect(canLitan('GUEST', 'loan:request')).toBe(false);
  });

  it('valide les entrées avec Zod et lève une ApiException 422', () => {
    const schema = z.object({ name: z.string().min(2) });
    expect(parseOrThrow(schema, { name: 'Oscillo' })).toEqual({ name: 'Oscillo' });
    expect(() => parseOrThrow(schema, { name: '' })).toThrow();
  });

  it('borne correctement la pagination', () => {
    expect(parsePagination({ page: '0', pageSize: '500' })).toEqual({
      page: 1,
      pageSize: 100,
      skip: 0,
      take: 100,
    });
    expect(parsePagination({ page: '3', pageSize: '10' })).toEqual({
      page: 3,
      pageSize: 10,
      skip: 20,
      take: 10,
    });
  });
});
