import { formatDayLong, formatTimeRange } from '../lib/format';
import type { Tone } from '../ui/badge';
import type { Defense, DefenseSlot, DefenseStatus, SeatRole } from './types';

export const STATUS_LABELS: Record<DefenseStatus, { label: string; tone: Tone }> = {
  scheduled: { label: 'Programmée', tone: 'info' },
  held: { label: 'Tenue', tone: 'warning' },
  report_submitted: { label: 'Rapport déposé', tone: 'success' },
  archived: { label: 'Archivée', tone: 'neutral' },
};

export const ROLE_LABELS: Record<SeatRole, string> = {
  student: 'Étudiant',
  supervisor: 'Encadrant',
  president: 'Président du jury',
  member: 'Examinateur',
};

/** « dimanche 20 juin 2027, 09:00–10:30 » */
export const slotTime = ({ startsAt, endsAt }: DefenseSlot) =>
  `${formatDayLong(startsAt)}, ${formatTimeRange(startsAt, endsAt)}`;

/** Le jury de trois : les deux examinateurs, président d'abord, puis l'encadrant. */
export const juryOf = (defense: Pick<Defense, 'examiners' | 'supervisorId'>) => [
  ...defense.examiners,
  { teacherId: defense.supervisorId, role: 'supervisor' as const },
];

export function roleIn(defense: Defense, personId: string): SeatRole | undefined {
  if (defense.studentId === personId) return 'student';
  return juryOf(defense).find((seat) => seat.teacherId === personId)?.role;
}

export const isPresident = (defense: Defense, personId: string) =>
  roleIn(defense, personId) === 'president';
