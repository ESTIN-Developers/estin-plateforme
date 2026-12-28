import { HttpException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import {
  isSameJury,
  juryErrors,
  parseExaminers,
  presidentFirst,
  readReschedule,
  readSchedule,
  type Examiner,
} from './defense-rules.js';

const president = (teacherId: string): Examiner => ({ teacherId, role: 'president' });
const member = (teacherId: string): Examiner => ({ teacherId, role: 'member' });
const jury = [president('ens-0001'), member('ens-0002')];

describe('examinateurs demandés', () => {
  it('accepte deux enseignants distincts dont un président', () => {
    expect(parseExaminers(jury)).toEqual(jury);
  });

  it.each<[string, unknown, string]>([
    ['aucun jury', undefined, 'REQUIRED'],
    ['pas une liste', 'ens-0001', 'TYPE'],
    ['un rôle absent', [president('ens-0001'), { teacherId: 'ens-0002' }], 'TYPE'],
    ['un champ inconnu', [president('ens-0001'), { ...member('ens-0002'), note: 'x' }], 'TYPE'],
    ['un seul examinateur', [president('ens-0001')], 'EXAMINER_COUNT'],
    ['trois examinateurs', [...jury, member('ens-0003')], 'EXAMINER_COUNT'],
    ['le même deux fois', [president('ens-0001'), member('ens-0001')], 'DUPLICATE_EXAMINER'],
    ['un étudiant au jury', [president('ens-0001'), member('etu-0083')], 'NOT_ALLOWED'],
    [
      'un rôle inconnu',
      [president('ens-0001'), { teacherId: 'ens-0002', role: 'chef' }],
      'NOT_ALLOWED',
    ],
    [
      'l’encadrant envoyé avec son rôle',
      [president('ens-0001'), { teacherId: 'ens-0002', role: 'supervisor' }],
      'NOT_ALLOWED',
    ],
    ['aucun président', [member('ens-0001'), member('ens-0002')], 'ONE_PRESIDENT'],
    ['deux présidents', [president('ens-0001'), president('ens-0002')], 'ONE_PRESIDENT'],
  ])('refuse : %s', (_name, value, rule) => {
    expect(parseExaminers(value)).toMatchObject({ path: 'examiners', rule });
  });

  const teachers = new Map(
    ['ens-0001', 'ens-0002', 'ens-0010'].map((id) => [id, { active: id !== 'ens-0002' }]),
  );

  it.each<[string, Examiner[], string]>([
    [
      'l’encadrant comme examinateur',
      [president('ens-0001'), member('ens-0010')],
      'SUPERVISOR_MEMBER_BY_RIGHT',
    ],
    [
      'l’encadrant comme président',
      [president('ens-0010'), member('ens-0001')],
      'SUPERVISOR_MEMBER_BY_RIGHT',
    ],
    ['un enseignant inactif', jury, 'NOT_ACTIVE_TEACHER'],
    ['un inconnu', [president('ens-0001'), member('ens-0099')], 'NOT_ACTIVE_TEACHER'],
  ])('refuse : %s', (_name, examiners, rule) => {
    expect(juryErrors({ supervisorId: 'ens-0010', examiners }, teachers)).toMatchObject([
      { path: 'examiners', rule },
    ]);
  });

  it('range le président d’abord', () => {
    expect(presidentFirst([member('ens-0001'), president('ens-0002')])).toEqual([
      president('ens-0002'),
      member('ens-0001'),
    ]);
  });

  it.each<[string, Examiner[], boolean]>([
    ['les mêmes dans un autre ordre', [member('ens-0002'), president('ens-0001')], true],
    ['rôles échangés', [president('ens-0002'), member('ens-0001')], false],
    ['un autre membre', [president('ens-0001'), member('ens-0003')], false],
  ])('même jury : %s → %s', (_name, other, same) => {
    expect(isSameJury(jury, other)).toBe(same);
  });
});

describe('demandes', () => {
  /** Champs signalés par la réponse 422. */
  function invalidPaths(read: () => unknown): string[] {
    try {
      read();
    } catch (error) {
      const body = (error as HttpException).getResponse() as {
        detail: { fields: { path: string }[] };
      };
      return body.detail.fields.map((field) => field.path);
    }
    throw new Error('La demande a été acceptée.');
  }

  it('signale tous les champs manquants à la fois', () => {
    expect(invalidPaths(() => readSchedule({}))).toEqual(['assignmentId', 'slotId', 'examiners']);
  });

  it('une reprogrammation ne change pas de dossier', () => {
    const body = { assignmentId: 'x', slotId: 'y', examiners: jury };
    expect(invalidPaths(() => readReschedule(body))).toEqual(['assignmentId']);
    expect(readSchedule(body)).toEqual(body);
  });
});
