import { describe, expect, it } from 'vitest';
import {
  addDays,
  dayOf,
  localDay,
  localInstant,
  localTime,
  minutesOf,
  pfeTimeZone,
  readableDate,
  toDateColumn,
  toTime,
} from './dates.js';

const TZ = 'Africa/Algiers';

describe("dates et heures dans le fuseau de l'établissement", () => {
  it('fuseau : PFE_TIMEZONE, sinon Africa/Algiers', () => {
    expect(pfeTimeZone({})).toBe('Africa/Algiers');
    expect(pfeTimeZone({ PFE_TIMEZONE: 'Europe/Paris' })).toBe('Europe/Paris');
  });

  it('jour et heure locaux d’un instant (Alger : UTC+1)', () => {
    const instant = new Date('2027-06-14T23:30:00.000Z');
    expect(localDay(instant, TZ)).toBe('2027-06-15');
    expect(localTime(instant, TZ)).toBe('00:30');
  });

  it('instant correspondant à un jour et une heure locaux', () => {
    expect(localInstant('2027-06-15', '09:00', TZ).toISOString()).toBe('2027-06-15T08:00:00.000Z');
  });

  it('colonnes « date » : minuit UTC, aller-retour AAAA-MM-JJ', () => {
    expect(toDateColumn('2027-06-15').toISOString()).toBe('2027-06-15T00:00:00.000Z');
    expect(dayOf(toDateColumn('2027-06-15'))).toBe('2027-06-15');
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
  });

  it('heures HH:MM ↔ minutes', () => {
    expect(minutesOf('08:30')).toBe(510);
    expect(toTime(510)).toBe('08:30');
    expect(toTime(minutesOf('23:59'))).toBe('23:59');
  });

  it('date lisible en français', () => {
    expect(readableDate(toDateColumn('2027-06-15'))).toBe('15 juin 2027');
    expect(readableDate(toDateColumn('2026-12-01'))).toBe('1er décembre 2026');
  });
});
