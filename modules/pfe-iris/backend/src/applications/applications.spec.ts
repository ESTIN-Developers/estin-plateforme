import { describe, expect, it } from 'vitest';
import { ApiException } from '@estin/shell-nest';
import {
  parseApplicationCreate,
  parseApplicationDecision,
  parseApplicationListQuery,
} from './applications.types.js';

function catchApiError(fn: () => unknown): ApiException {
  try {
    fn();
  } catch (error) {
    if (error instanceof ApiException) return error;
    throw error;
  }
  throw new Error('ApiException attendue.');
}

describe('validation des candidatures', () => {
  it('valide la motivation (10..1000 caractères)', () => {
    expect(
      parseApplicationCreate({ motivation: '  Motivation suffisante pour le sujet.  ' }),
    ).toEqual({ motivation: 'Motivation suffisante pour le sujet.' });

    const tooShort = catchApiError(() => parseApplicationCreate({ motivation: 'court' }));
    expect(tooShort.getStatus()).toBe(422);
    const body = tooShort.getResponse() as { detail: { fields: Array<{ path: string }> } };
    expect(body.detail.fields[0]?.path).toBe('motivation');

    const tooLong = catchApiError(() => parseApplicationCreate({ motivation: 'x'.repeat(1001) }));
    expect(tooLong.getStatus()).toBe(422);
  });

  it('valide les décisions accepted/rejected et le commentaire optionnel', () => {
    expect(parseApplicationDecision({ decision: 'accepted' })).toEqual({
      decision: 'accepted',
      comment: null,
    });
    expect(
      parseApplicationDecision({ decision: 'rejected', comment: '  Profil différent.  ' }),
    ).toEqual({
      decision: 'rejected',
      comment: 'Profil différent.',
    });

    const bad = catchApiError(() => parseApplicationDecision({ decision: 'withdrawn' }));
    expect(bad.getStatus()).toBe(422);
  });

  it('valide les filtres de liste des candidatures', () => {
    expect(parseApplicationListQuery({ status: 'pending', page: '2', pageSize: '15' })).toEqual({
      page: 2,
      pageSize: 15,
      status: 'pending',
      subjectId: undefined,
      studentId: undefined,
    });

    const badStatus = catchApiError(() => parseApplicationListQuery({ status: 'invalid' }));
    expect(badStatus.getStatus()).toBe(422);
  });
});
