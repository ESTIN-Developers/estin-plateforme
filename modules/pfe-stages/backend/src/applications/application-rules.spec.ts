import { describe, expect, it } from 'vitest';
import { readApplication, readRejection, readSettings } from './application-rules.js';

/** Champs et règles refusés, ou rien si la lecture passe. */
function refused(read: () => unknown): string[] {
  try {
    read();
    return [];
  } catch (error) {
    const { detail } = (error as { getResponse(): unknown }).getResponse() as {
      detail: { fields: { path: string; rule: string }[] };
    };
    return detail.fields.map(({ path, rule }) => `${path} ${rule}`);
  }
}

describe('dépôt d’une candidature', () => {
  const read = (motivation: string) => () => readApplication({ subjectId: 'x', motivation });

  it.each<[string, string, string[]]>([
    ['30 caractères suffisent', 'é'.repeat(30), []],
    ['2000 caractères au plus', 'é'.repeat(2000), []],
    ['absente', '', ['motivation REQUIRED']],
    ['comptée sans les espaces autour', `   ${'a'.repeat(29)}   `, ['motivation MIN_LENGTH']],
    ['trop longue', 'é'.repeat(2001), ['motivation MAX_LENGTH']],
  ])('motivation : %s', (_name, motivation, expected) => {
    expect(refused(read(motivation))).toEqual(expected);
  });

  it('exige un sujet et refuse les champs inconnus', () => {
    const body = { motivation: 'a'.repeat(30), studentId: 'etu-0001' };
    expect(refused(() => readApplication(body))).toEqual([
      'studentId NOT_ALLOWED',
      'subjectId REQUIRED',
    ]);
  });
});

describe('motif d’un refus', () => {
  it.each([{}, { reason: '   ' }])('est facultatif (%o)', (body) => {
    expect(readRejection(body)).toEqual({ reason: null });
  });

  it('est rendu sans les espaces autour, 2000 caractères au plus', () => {
    expect(readRejection({ reason: ' Profil éloigné. ' })).toEqual({ reason: 'Profil éloigné.' });
    expect(refused(() => readRejection({ reason: 'a'.repeat(2001) }))).toEqual([
      'reason MAX_LENGTH',
    ]);
  });
});

describe('limite de candidatures', () => {
  it.each([1, 20, null])('accepte %s', (maxApplications) => {
    expect(readSettings({ maxApplications })).toEqual({ maxApplications });
  });

  it.each<[unknown, string]>([
    [{ maxApplications: 0 }, 'maxApplications MINIMUM'],
    [{ maxApplications: 21 }, 'maxApplications MAXIMUM'],
    [{ maxApplications: '3' }, 'maxApplications TYPE'],
    [{}, 'maxApplications REQUIRED'],
  ])('refuse %o', (body, expected) => {
    expect(refused(() => readSettings(body))).toEqual([expected]);
  });
});
