import { describe, expect, it } from 'vitest';
import { readAcceptance, readCancellation, readChange } from './assignment-rules.js';

const REASON = 'Changement demandé par le département.';

describe('demandes sur une affectation', () => {
  it.each<[string, () => unknown]>([
    ['une acceptation sans candidature', () => readAcceptance({})],
    ['une annulation sans motif', () => readCancellation({ reason: '   ' })],
    ['un motif de moins de 10 caractères', () => readCancellation({ reason: 'court' })],
    ['un motif de plus de 2000 caractères', () => readCancellation({ reason: 'a'.repeat(2001) })],
    ['un changement sans sujet', () => readChange({ reason: REASON })],
    ['un changement sans motif', () => readChange({ subjectId: 'x' })],
  ])('refuse %s', (_name, read) => {
    expect(read).toThrow();
  });

  it('rend le motif sans espaces et l’identifiant du sujet en minuscules', () => {
    expect(readChange({ subjectId: 'ABC', reason: ` ${REASON} ` })).toEqual({
      subjectId: 'abc',
      reason: REASON,
    });
  });
});
