import { describe, expect, it } from 'vitest';
import { ApiException } from '@estin/shell-nest';
import {
  parseEligibleFlag,
  parseTeacherEligibility,
  parseTeacherUnavailabilityWrite,
  parseTimeSlotWrite,
} from './planning.types.js';

function catchApiError(fn: () => unknown): ApiException {
  try {
    fn();
  } catch (error) {
    if (error instanceof ApiException) return error;
    throw error;
  }
  throw new Error('ApiException attendue.');
}

describe('validation planification', () => {
  it('valide un créneau horaire et refuse un intervalle inversé', () => {
    const valid = parseTimeSlotWrite({
      label: '  Matin 1  ',
      startsAt: '2027-06-15T08:00:00Z',
      endsAt: '2027-06-15T09:00:00Z',
    });
    expect(valid.label).toBe('Matin 1');
    expect(valid.active).toBe(true);

    const inverted = catchApiError(() =>
      parseTimeSlotWrite({
        label: 'Invalide',
        startsAt: '2027-06-15T10:00:00Z',
        endsAt: '2027-06-15T09:00:00Z',
      }),
    );
    expect(inverted.getStatus()).toBe(422);
  });

  it('valide les payloads d’éligibilité et d’indisponibilité', () => {
    expect(parseTeacherEligibility({ teacherId: ' ens-0009 ', eligible: true })).toEqual({
      teacherId: 'ens-0009',
      eligible: true,
    });
    expect(parseEligibleFlag({ eligible: false })).toBe(false);

    const unav = parseTeacherUnavailabilityWrite({
      teacherId: 'ens-0009',
      startsAt: '2027-06-16T08:00:00Z',
      endsAt: '2027-06-16T12:00:00Z',
      reason: '  Mission extérieure  ',
    });
    expect(unav.reason).toBe('Mission extérieure');

    const badFlag = catchApiError(() => parseEligibleFlag({ eligible: 'oui' }));
    expect(badFlag.getStatus()).toBe(422);
  });
});
