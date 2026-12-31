/** Fuseau du laboratoire : les jours (« aujourd'hui », échéances) s'y calculent. */
export const LAB_TIME_ZONE = 'Africa/Algiers';

const dayFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: LAB_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export const today = (now: Date = new Date()): string => dayFormat.format(now);
/** Colonne `date` (minuit UTC) depuis « AAAA-MM-JJ », et inversement. */
export const toColumn = (day: string): Date => new Date(`${day}T00:00:00.000Z`);
export const toDay = (column: Date): string => column.toISOString().slice(0, 10);

export const addDays = (day: string, count: number): string => {
  const date = toColumn(day);
  date.setUTCDate(date.getUTCDate() + count);
  return toDay(date);
};

/** Premier instant d'un jour local (Algérie : UTC+1, sans heure d'été). */
export const startOfDay = (day: string): Date => new Date(`${day}T00:00:00.000+01:00`);
