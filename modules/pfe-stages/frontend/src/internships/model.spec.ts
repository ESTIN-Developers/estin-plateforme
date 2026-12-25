import { describe, expect, it } from 'vitest';
import { assignment } from '../testing/application';
import { internship } from '../testing/internship';
import {
  COUNTRY_OPTIONS,
  declarationState,
  durationInMonths,
  formatLongDay,
} from './model';

describe('déclaration de stage : règles d’affichage', () => {
  it('propose l’Algérie d’abord, puis les pays par ordre alphabétique', () => {
    expect(COUNTRY_OPTIONS[0]).toEqual({ value: 'DZ', label: 'Algérie' });
    const others = COUNTRY_OPTIONS.slice(1).map(({ label }) => label);
    expect(others).toEqual([...others].sort(new Intl.Collator('fr').compare));
    expect(COUNTRY_OPTIONS).toHaveLength(249);
  });

  it.each([
    ['2027-02-01', '2027-05-31', 4],
    ['2027-01-15', '2027-07-14', 6],
    ['2027-02-01', '2027-06-20', 4],
    ['2027-08-31', '2028-02-28', 6],
  ])('compte les mois du %s au %s, dernier jour compris', (startsOn, endsOn, months) => {
    expect(durationInMonths(startsOn, endsOn)).toBe(months);
  });

  it('écrit un jour en toutes lettres', () => {
    expect(formatLongDay('2027-05-31')).toBe('31 mai 2027');
  });

  it.each([
    ['submitted', true],
    ['approved', true],
    ['rejected', false],
    ['withdrawn', false],
  ] as const)('une déclaration « %s » occupe l’affectation : %s', (status, occupied) => {
    const { open } = declarationState([assignment()], [internship({ status })]);
    expect(Boolean(open)).toBe(occupied);
  });

  it('ignore une affectation annulée et la déclaration d’une autre affectation', () => {
    expect(declarationState([assignment({ status: 'cancelled' })], []).assignment).toBeUndefined();
    const other = internship({ assignmentId: 'autre' });
    expect(declarationState([assignment()], [other]).open).toBeUndefined();
  });
});
