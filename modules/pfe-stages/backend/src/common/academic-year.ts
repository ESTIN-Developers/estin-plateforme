export const ACADEMIC_YEAR_PATTERN = /^[0-9]{4}-[0-9]{4}$/;

const ALGIERS = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Algiers',
  year: 'numeric',
  month: '2-digit',
});

/** Année universitaire contenant `date` (« 2026-2027 ») ; elle commence le 1er septembre à Alger. */
export function academicYearOf(date: Date): string {
  const parts = ALGIERS.formatToParts(date);
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const start = part('month') >= 9 ? part('year') : part('year') - 1;
  return `${start}-${start + 1}`;
}
