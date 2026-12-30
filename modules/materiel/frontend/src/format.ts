const day = new Intl.DateTimeFormat('fr-FR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'Africa/Algiers',
});
const time = new Intl.DateTimeFormat('fr-FR', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Africa/Algiers',
});

export const NONE = '—';

/** `jj/mm/aaaa`, depuis un jour (« 2026-12-14 ») ou un instant ISO. */
export const formatDay = (value: string | null | undefined): string =>
  value ? day.format(new Date(value)) : NONE;

/** `jj/mm/aaaa hh:mm`. */
export const formatInstant = (value: string | null | undefined): string =>
  value ? `${day.format(new Date(value))} ${time.format(new Date(value))}` : NONE;

/** Aujourd'hui, « AAAA-MM-JJ », au fuseau du laboratoire. */
export const todayInput = (): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Algiers' }).format(new Date());

/** Nom d'une personne, ou son identifiant si le référentiel ne l'a pas donné. */
export const personLabel = (person: { id: string; name: string | null } | null): string =>
  person ? (person.name ?? person.id) : NONE;
