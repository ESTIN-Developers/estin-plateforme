import { describe, expect, it } from 'vitest';
import { academicYearOf } from './academic-year.js';

describe('academicYearOf', () => {
  it.each([
    ['2026-12-25T10:00:00Z', '2026-2027'],
    ['2027-08-31T12:00:00Z', '2026-2027'],
    ['2027-09-01T00:00:00Z', '2027-2028'],
    // 23 h 30 UTC le 31 août = 0 h 30 le 1er septembre à Alger.
    ['2027-08-31T23:30:00Z', '2027-2028'],
    ['2027-08-31T22:30:00Z', '2026-2027'],
  ])('%s → %s', (date, year) => {
    expect(academicYearOf(new Date(date))).toBe(year);
  });
});
