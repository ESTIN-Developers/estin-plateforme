// Les dates de l'école sont celles d'Alger (UTC+1 toute l'année), quel que soit le poste.
const TIME_ZONE = 'Africa/Algiers';

function formatter(locale: string, options: Intl.DateTimeFormatOptions) {
  const format = new Intl.DateTimeFormat(locale, { timeZone: TIME_ZONE, ...options });
  return (iso: string) => format.format(new Date(iso));
}

/** « 1 sujet », « 3 sujets ». */
export const countOf = (count: number, singular: string, plural = `${singular}s`) =>
  `${count} ${count > 1 ? plural : singular}`;

/** « 20/06/2027 » */
export const formatDate = formatter('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });

/** « dimanche 20 juin 2027 » */
export const formatDayLong = formatter('fr-FR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

/** « 09:00 » */
export const formatTime = formatter('fr-FR', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** « 20/06/2027 à 09:00 » */
export const formatDateTime = (iso: string) => `${formatDate(iso)} à ${formatTime(iso)}`;

/** « 09:00–10:30 » */
export const formatTimeRange = (start: string, end: string) =>
  `${formatTime(start)}–${formatTime(end)}`;

/** « 2027-06-20 » : le jour à Alger, valeur d'un `<input type="date">` et clé de regroupement. */
export const dayKey = formatter('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' });

/** Instant ISO d'une date et d'une heure saisies à l'heure d'Alger (« 2027-06-20 », « 09:00 »). */
export const toInstant = (date: string, time: string) =>
  new Date(`${date}T${time}:00+01:00`).toISOString();

/** « 2026-2027 » : l'année universitaire qui contient cet instant ; elle commence le 1er septembre. */
export function academicYearOf(iso: string) {
  const day = dayKey(iso);
  const year = Number(day.slice(0, 4));
  const start = Number(day.slice(5, 7)) >= 9 ? year : year - 1;
  return `${start}-${start + 1}`;
}
