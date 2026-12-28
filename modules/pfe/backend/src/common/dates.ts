/**
 * Dates et heures dans le fuseau de l'établissement (repris de code:apps/api/src/common/utils/dates.ts).
 * Les colonnes « date » (jours) sont stockées à minuit UTC ; les instants en timestamptz ; les heures
 * des plages de soutenance en « HH:MM », heure locale.
 */

/** Fuseau de l'établissement : PFE_TIMEZONE, sinon Africa/Algiers (ancien APP_TIMEZONE). */
export const PFE_TIME_ZONE_DEFAULT = 'Africa/Algiers';

export function pfeTimeZone(env: NodeJS.ProcessEnv = process.env): string {
  return env['PFE_TIMEZONE'] ?? PFE_TIME_ZONE_DEFAULT;
}

const parts = (instant: Date, timeZone: string) => {
  const formatted = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instant);
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    formatted.find((part) => part.type === type)?.value ?? '';
  return {
    day: `${value('year')}-${value('month')}-${value('day')}`,
    time: `${value('hour')}:${value('minute')}`,
  };
};

/** Jour local « AAAA-MM-JJ » d'un instant. */
export const localDay = (instant: Date, timeZone: string): string => parts(instant, timeZone).day;

/** Heure locale « HH:MM » d'un instant. */
export const localTime = (instant: Date, timeZone: string): string => parts(instant, timeZone).time;

/** Jour « AAAA-MM-JJ » d'une colonne date. */
export const dayOf = (column: Date): string => column.toISOString().slice(0, 10);

/** Colonne date à partir de « AAAA-MM-JJ ». */
export const toDateColumn = (day: string): Date => new Date(`${day}T00:00:00.000Z`);

/** Instant correspondant à un jour et une heure locaux. */
export const localInstant = (day: string, time: string, timeZone: string): Date => {
  const naive = new Date(`${day}T${time}:00.000Z`);
  // Décalage du fuseau à cet instant (pas d'heure d'été en Algérie, mais on reste général).
  const seen = parts(naive, timeZone);
  const shifted = new Date(`${seen.day}T${seen.time}:00.000Z`);
  return new Date(naive.getTime() - (shifted.getTime() - naive.getTime()));
};

/** « HH:MM » → minutes depuis minuit. */
export const minutesOf = (time: string): number => {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  return hours * 60 + minutes;
};

/** Minutes depuis minuit → « HH:MM ». */
export const toTime = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

export const addDays = (day: string, count: number): string => {
  const date = toDateColumn(day);
  date.setUTCDate(date.getUTCDate() + count);
  return dayOf(date);
};

const readableDay = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

/** « 18 juin 2026 », « 1er juin 2026 » pour une colonne date. */
export const readableDate = (column: Date): string =>
  readableDay.format(column).replace(/^1 /, '1er ');
