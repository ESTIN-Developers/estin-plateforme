import { describe, expect, it } from 'vitest';
import { dueOf, nextDueOn } from './maintenance-rules.js';

describe('échéances de maintenance préventive', () => {
  const plan = { plannedOn: '2027-01-10', reminderDays: 7, active: true };
  it.each([
    ['2027-01-02', 'planned'],
    ['2027-01-03', 'soon'],
    ['2027-01-10', 'soon'],
    ['2027-01-11', 'overdue'],
  ])('le %s : %s', (day, due) => expect(dueOf(plan, day)).toBe(due));

  it('ignore une maintenance suspendue', () => {
    expect(dueOf({ ...plan, active: false }, '2027-02-01')).toBe('suspended');
  });

  it('compte la périodicité à partir de la réalisation, fins de mois et années bissextiles comprises', () => {
    expect(nextDueOn('2026-12-27', 30)).toBe('2027-01-26');
    expect(nextDueOn('2028-02-28', 1)).toBe('2028-02-29');
  });
});
