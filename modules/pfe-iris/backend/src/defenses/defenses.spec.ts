import { describe, expect, it } from 'vitest';
import { ApiException } from '@estin/shell-nest';
import { parseDefenseCancel, parseDefenseWrite } from './defenses.types.js';

const ASSIGNMENT_ID = '11111111-1111-4111-8111-111111111111';

function catchApiError(fn: () => unknown): ApiException {
  try {
    fn();
  } catch (error) {
    if (error instanceof ApiException) return error;
    throw error;
  }
  throw new Error('ApiException attendue.');
}

describe('validation soutenances', () => {
  it('valide une soutenance avec exactement 3 membres distincts et 1 président', () => {
    const parsed = parseDefenseWrite({
      assignmentId: ASSIGNMENT_ID,
      roomId: 'sal-c101',
      startsAt: '2027-06-15T09:00:00Z',
      endsAt: '2027-06-15T10:00:00Z',
      jury: [
        { teacherId: 'ens-0001', isPresident: true },
        { teacherId: 'ens-0002', isPresident: false },
        { teacherId: 'ens-0003', isPresident: false },
      ],
    });
    expect(parsed.jury).toHaveLength(3);
  });

  it('refuse jury incomplet, doublon, absence ou doublon de président', () => {
    const incomplete = catchApiError(() =>
      parseDefenseWrite({
        assignmentId: ASSIGNMENT_ID,
        roomId: 'sal-c101',
        startsAt: '2027-06-15T09:00:00Z',
        endsAt: '2027-06-15T10:00:00Z',
        jury: [
          { teacherId: 'ens-0001', isPresident: true },
          { teacherId: 'ens-0002', isPresident: false },
        ],
      }),
    );
    expect(incomplete.getStatus()).toBe(422);

    const dupAndNoPresident = catchApiError(() =>
      parseDefenseWrite({
        assignmentId: ASSIGNMENT_ID,
        roomId: 'sal-c101',
        startsAt: '2027-06-15T09:00:00Z',
        endsAt: '2027-06-15T10:00:00Z',
        jury: [
          { teacherId: 'ens-0001', isPresident: false },
          { teacherId: 'ens-0001', isPresident: false },
          { teacherId: 'ens-0003', isPresident: false },
        ],
      }),
    );
    expect(dupAndNoPresident.getStatus()).toBe(422);
  });

  it('valide le motif d’annulation', () => {
    expect(parseDefenseCancel({ reason: 'Salle indisponible.' }).reason).toBe(
      'Salle indisponible.',
    );
    expect(catchApiError(() => parseDefenseCancel({ reason: 'abc' })).getStatus()).toBe(422);
  });
});
