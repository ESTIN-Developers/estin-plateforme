import { describe, expect, it } from 'vitest';
import { ApiException } from '@estin/shell-nest';
import { parseDocumentType, parseDossierListQuery } from './dossiers.types.js';

function catchApiError(fn: () => unknown): ApiException {
  try {
    fn();
  } catch (error) {
    if (error instanceof ApiException) return error;
    throw error;
  }
  throw new Error('ApiException attendue.');
}

describe('validation des dossiers et documents', () => {
  it('valide les trois types de documents autorisés', () => {
    expect(parseDocumentType('authorization')).toBe('authorization');
    expect(parseDocumentType(' thesis ')).toBe('thesis');
    expect(parseDocumentType('plagiarism_report')).toBe('plagiarism_report');

    const invalid = catchApiError(() => parseDocumentType('rapport_final'));
    expect(invalid.getStatus()).toBe(422);
    expect(
      (invalid.getResponse() as { detail: { fields: Array<{ path: string }> } }).detail.fields[0]
        ?.path,
    ).toBe('type');
  });

  it('valide les paramètres de liste complete et academicYearId', () => {
    expect(
      parseDossierListQuery({ complete: 'true', academicYearId: 'au-2026-2027', page: '2' }),
    ).toEqual({
      page: 2,
      pageSize: 20,
      complete: true,
      academicYearId: 'au-2026-2027',
    });

    const invalid = catchApiError(() => parseDossierListQuery({ complete: 'oui' }));
    expect(invalid.getStatus()).toBe(422);
  });
});
