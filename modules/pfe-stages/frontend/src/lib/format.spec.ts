import { describe, expect, it } from 'vitest';
import {
  countOf,
  dayKey,
  formatDate,
  formatDateTime,
  formatDayLong,
  formatTimeRange,
  toInstant,
  academicYearOf,
} from './format';

describe('dates à l’heure d’Alger', () => {
  it('change de jour à minuit à Alger, pas à minuit UTC', () => {
    expect(formatDate('2027-06-19T23:30:00Z')).toBe('20/06/2027');
    expect(dayKey('2027-06-19T23:30:00Z')).toBe('2027-06-20');
    expect(formatDateTime('2027-06-19T23:00:00Z')).toBe('20/06/2027 à 00:00');
  });

  it('écrit le jour en toutes lettres et une plage sur 24 heures', () => {
    expect(formatDayLong('2027-06-20T08:00:00Z')).toBe('dimanche 20 juin 2027');
    expect(formatTimeRange('2027-06-20T12:00:00Z', '2027-06-20T13:30:00Z')).toBe('13:00–14:30');
  });

  it('lit une date et une heure saisies comme celles d’Alger', () => {
    expect(toInstant('2027-06-20', '09:00')).toBe('2027-06-20T08:00:00.000Z');
  });

  it('accorde le nom au nombre', () => {
    expect(countOf(1, 'sujet')).toBe('1 sujet');
    expect(countOf(3, 'sujet')).toBe('3 sujets');
    expect(countOf(2, 'avis non lu', 'avis non lus')).toBe('2 avis non lus');
  });
});

describe('année universitaire', () => {
  it('commence le 1er septembre à Alger', () => {
    expect(academicYearOf('2027-08-31T22:59:59.000Z')).toBe('2026-2027');
    expect(academicYearOf('2027-08-31T23:00:00.000Z')).toBe('2027-2028');
  });
});
