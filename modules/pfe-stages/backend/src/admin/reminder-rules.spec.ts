import { describe, expect, it } from 'vitest';
import type { DocumentType } from '../documents/pfe-file.js';
import { readFileIds, recipientsOf } from './reminder-rules.js';

const STUDENT = 'etu-0083';
const SUPERVISOR = 'ens-0010';
const toStudent = (...documents: DocumentType[]) => ({ recipientId: STUDENT, documents });
const toSupervisor = { recipientId: SUPERVISOR, documents: ['authorization'] };

describe('recipientsOf', () => {
  it.each<[DocumentType[], object[]]>([
    [[], []],
    [['authorization'], [toSupervisor]],
    [['thesis'], [toStudent('thesis')]],
    [['plagiarism_report'], [toStudent('plagiarism_report')]],
    [['thesis', 'plagiarism_report'], [toStudent('thesis', 'plagiarism_report')]],
    [
      ['authorization', 'thesis'],
      [toStudent('thesis'), toSupervisor],
    ],
    [
      ['authorization', 'thesis', 'plagiarism_report'],
      [toStudent('thesis', 'plagiarism_report'), toSupervisor],
    ],
  ])('pièces manquantes %j : chacun est relancé pour les siennes', (missing, expected) => {
    expect(recipientsOf(STUDENT, SUPERVISOR, missing)).toEqual(expected);
  });
});

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** Les règles refusées, lues dans l'erreur 422. */
function rulesOf(body: unknown): string[] {
  try {
    readFileIds(body);
    return [];
  } catch (error) {
    const response = (error as { getResponse(): unknown }).getResponse();
    const { detail } = response as { detail: { fields: { path: string; rule: string }[] } };
    return detail.fields.map(({ path, rule }) => `${path}:${rule}`);
  }
}

describe('readFileIds', () => {
  it.each([undefined, {}, { fileIds: null }])('%j : tous les dossiers incomplets', (body) => {
    expect(readFileIds(body)).toBeNull();
  });

  it('accepte jusqu’à 500 dossiers, sans tenir compte de la casse', () => {
    const many = Array.from({ length: 500 }, (_, n) => id(n));
    expect(readFileIds({ fileIds: many })).toEqual(many);
    const upper = 'ABCDEF00-0000-4000-8000-000000000000';
    expect(readFileIds({ fileIds: [upper] })).toEqual([upper.toLowerCase()]);
  });

  it.each([
    ['une liste vide', { fileIds: [] }, 'fileIds:REQUIRED'],
    [
      '501 dossiers',
      { fileIds: Array.from({ length: 501 }, (_, n) => id(n)) },
      'fileIds:MAX_ITEMS',
    ],
    ['un identifiant mal formé', { fileIds: ['urn:uuid:' + id(1)] }, 'fileIds:FORMAT'],
    ['un doublon', { fileIds: [id(1), id(2), id(1)] }, 'fileIds:UNIQUE'],
    ['autre chose qu’une liste', { fileIds: id(1) }, 'fileIds:TYPE'],
    ['un champ inconnu', { ids: [] }, 'ids:NOT_ALLOWED'],
  ])('refuse %s', (_name, body, rule) => {
    expect(rulesOf(body)).toEqual([rule]);
  });
});
