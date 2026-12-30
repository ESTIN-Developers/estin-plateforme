import { describe, expect, it } from 'vitest';
import { ApiException } from '@estin/shell-nest';
import {
  parseAssignmentCancel,
  parseAssignmentCreate,
  parseAssignmentListQuery,
} from './assignments.types.js';

function catchApiError(fn: () => unknown): ApiException {
  try {
    fn();
  } catch (error) {
    if (error instanceof ApiException) return error;
    throw error;
  }
  throw new Error('ApiException attendue.');
}

describe('validation des affectations', () => {
  it('valide applicationId (UUID obligatoire)', () => {
    const validId = '11111111-1111-4111-8111-111111111111';
    expect(parseAssignmentCreate({ applicationId: `  ${validId}  ` })).toEqual({
      applicationId: validId,
    });

    const missing = catchApiError(() => parseAssignmentCreate({}));
    expect(missing.getStatus()).toBe(422);
    expect(
      (missing.getResponse() as { detail: { fields: Array<{ path: string }> } }).detail.fields[0]
        ?.path,
    ).toBe('applicationId');

    const invalid = catchApiError(() => parseAssignmentCreate({ applicationId: 'pas-un-uuid' }));
    expect(invalid.getStatus()).toBe(422);
  });

  it('valide le motif d’annulation (5..1000 caractères)', () => {
    expect(parseAssignmentCancel({ reason: '  Changement validé par le comité.  ' })).toEqual({
      reason: 'Changement validé par le comité.',
    });

    const tooShort = catchApiError(() => parseAssignmentCancel({ reason: 'non' }));
    expect(tooShort.getStatus()).toBe(422);
    expect(
      (tooShort.getResponse() as { detail: { fields: Array<{ path: string }> } }).detail.fields[0]
        ?.path,
    ).toBe('reason');

    const tooLong = catchApiError(() => parseAssignmentCancel({ reason: 'x'.repeat(1001) }));
    expect(tooLong.getStatus()).toBe(422);
  });

  it('valide les filtres de liste des affectations', () => {
    expect(
      parseAssignmentListQuery({ status: 'active', academicYearId: 'au-2026-2027', page: '1' }),
    ).toEqual({
      page: 1,
      pageSize: 20,
      status: 'active',
      academicYearId: 'au-2026-2027',
      subjectId: undefined,
    });

    const badStatus = catchApiError(() => parseAssignmentListQuery({ status: 'pending' }));
    expect(badStatus.getStatus()).toBe(422);
  });
});
