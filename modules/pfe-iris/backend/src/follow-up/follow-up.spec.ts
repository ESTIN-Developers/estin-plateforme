import { describe, expect, it } from 'vitest';
import { ApiException } from '@estin/shell-nest';
import { parseUnassignedStudentsQuery } from './follow-up.types.js';

describe('follow-up query parsing', () => {
  it('applique les valeurs par défaut et nettoie les filtres', () => {
    expect(
      parseUnassignedStudentsQuery({
        academicYearId: ' au-2026-2027 ',
        departmentId: ' dep-0002 ',
        q: ' Lina ',
      }),
    ).toEqual({
      page: 1,
      pageSize: 20,
      academicYearId: 'au-2026-2027',
      departmentId: 'dep-0002',
      q: 'Lina',
    });
  });

  it('refuse pageSize hors bornes ou recherche trop longue avec 422', () => {
    try {
      parseUnassignedStudentsQuery({ pageSize: '500', q: 'a'.repeat(121) });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ApiException);
      expect((error as ApiException).getStatus()).toBe(422);
    }
  });
});
