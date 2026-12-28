import { describe, expect, it } from 'vitest';
import type { Lookup, Student } from '../referentiel/referentiel.client.js';
import { pfeEnrolment } from './enrolment.js';

/** R46 : seuls les étudiants de dernière année (3CS), inscrits, de l'année en cours candidatent au PFE. */

const CURRENT: Lookup<string> = { status: 'found', value: 'au-2026-2027' };

const student = (overrides: Partial<Student> = {}): Student => ({
  id: 'etu-0083',
  firstName: 'Karim',
  lastName: 'Ouali',
  email: null,
  registrationNumber: '2022-0001',
  cohortId: 'pro-2026-3cs-ia',
  groupId: 'grp-2026-3cs-ia-g1',
  level: '3CS',
  departmentId: 'dep-0002',
  academicYearId: 'au-2026-2027',
  status: 'enrolled',
  ...overrides,
});
const found = (overrides: Partial<Student> = {}): Lookup<Student> => ({
  status: 'found',
  value: student(overrides),
});

describe('inscription au PFE (R46)', () => {
  it('3CS, inscrit, année en cours : dernière année, avec sa fiche (promotion)', () => {
    expect(pfeEnrolment(found(), CURRENT)).toEqual({ status: 'final-year', student: student() });
  });

  it.each([
    ['1CP (etu-0001)', { level: '1CP' as const, cohortId: 'pro-2026-1cp' }],
    ['1CS (etu-0055)', { level: '1CS' as const, cohortId: 'pro-2026-1cs-cyb' }],
    ['2CS', { level: '2CS' as const }],
    ['3CS suspendu', { status: 'suspended' as const }],
    [
      '3CS diplômé (année précédente)',
      { status: 'graduated' as const, academicYearId: 'au-2025-2026' },
    ],
    ['3CS inscrit, mais d’une autre année', { academicYearId: 'au-2025-2026' }],
  ])('%s : pas de dernière année', (_, overrides) => {
    expect(pfeEnrolment(found(overrides), CURRENT)).toEqual({ status: 'not-final-year' });
  });

  it('inconnu du référentiel, ou aucune année en cours : pas de dernière année', () => {
    expect(pfeEnrolment({ status: 'unknown' }, CURRENT)).toEqual({ status: 'not-final-year' });
    expect(pfeEnrolment(found(), { status: 'unknown' })).toEqual({ status: 'not-final-year' });
  });

  it('référentiel injoignable (fiche ou année) : rien n’est vérifié', () => {
    expect(pfeEnrolment({ status: 'unreachable' }, CURRENT)).toEqual({ status: 'unreachable' });
    expect(pfeEnrolment(found(), { status: 'unreachable' })).toEqual({ status: 'unreachable' });
    expect(pfeEnrolment({ status: 'unknown' }, { status: 'unreachable' })).toEqual({
      status: 'unreachable',
    });
  });
});
