import { byText, presidentFirst, type Examiner } from './defense-rules.js';
import type { SlotContent, TimeRange } from './slot-rules.js';

export type SeatRole = 'student' | 'supervisor' | Examiner['role'];

/** Une personne attendue à une soutenance, avec le rôle qu'elle y tient. */
export interface Seat {
  personId: string;
  role: SeatRole;
}

export interface People {
  studentId: string;
  supervisorId: string;
  examiners: readonly Examiner[];
}

/** Une soutenance programmée, vue par le planning. */
export interface Booking extends SlotContent {
  defenseId: string;
  seats: Seat[];
}

export type ConflictKind = 'room' | 'student' | 'supervisor' | 'jury';

export interface Conflict extends SlotContent {
  kind: ConflictKind;
  /** `null` pour une salle. */
  personId: string | null;
  /** Rôle tenu dans l'autre soutenance, `null` pour une salle. */
  role: SeatRole | null;
  defenseId: string;
}

/** Étudiant, encadrant, président, membre : le premier rôle d'une personne est le plus fort. */
export const seatsOf = ({ studentId, supervisorId, examiners }: People): Seat[] => [
  { personId: studentId, role: 'student' },
  { personId: supervisorId, role: 'supervisor' },
  ...presidentFirst(examiners).map(({ teacherId, role }) => ({ personId: teacherId, role })),
];

export const isExpectedAt = (people: People, personId: string) =>
  seatsOf(people).some((seat) => seat.personId === personId);

/** Deux plages qui se suivent ne se chevauchent pas. */
export const overlaps = (a: TimeRange, b: TimeRange) =>
  a.startsAt < b.endsAt && b.startsAt < a.endsAt;

const kindOf = (role: SeatRole): ConflictKind =>
  role === 'president' || role === 'member' ? 'jury' : role;

const conflictWith = (
  other: Booking,
  who: Pick<Conflict, 'kind' | 'personId' | 'role'>,
): Conflict => ({
  ...who,
  defenseId: other.defenseId,
  roomId: other.roomId,
  startsAt: other.startsAt,
  endsAt: other.endsAt,
});

/**
 * Tout ce qui empêche de tenir une soutenance dans la salle et aux heures voulues : la salle prise,
 * puis chaque personne attendue ailleurs, une fois par autre soutenance. La salle d'abord, ensuite
 * par début.
 */
export function findConflicts(
  wanted: SlotContent & { seats: readonly Seat[] },
  others: readonly Booking[],
): Conflict[] {
  const concurrent = others.filter((other) => overlaps(wanted, other));
  const rooms = concurrent
    .filter((other) => other.roomId === wanted.roomId)
    .map((other) => conflictWith(other, { kind: 'room', personId: null, role: null }));
  const people = concurrent.flatMap((other) =>
    wanted.seats.flatMap(({ personId, role }) => {
      const there = other.seats.find((seat) => seat.personId === personId);
      return there ? [conflictWith(other, { kind: kindOf(role), personId, role: there.role })] : [];
    }),
  );
  people.sort(
    (a, b) =>
      a.startsAt.getTime() - b.startsAt.getTime() ||
      byText(a.defenseId, b.defenseId) ||
      byText(a.personId ?? '', b.personId ?? ''),
  );
  return [...rooms, ...people];
}

const DAY = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Africa/Algiers',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});
const TIME = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Africa/Algiers',
  hour: '2-digit',
  minute: '2-digit',
});

/**
 * Nomme la première personne ou salle en cause et ses heures. `names` associe les identifiants du
 * référentiel à des noms ; un identifiant absent est repris tel quel.
 */
export function conflictMessage(
  first: Conflict,
  count: number,
  names: ReadonlyMap<string, string>,
): string {
  const name = (id: string) => names.get(id) ?? id;
  const when = `le ${DAY.format(first.startsAt)} de ${TIME.format(first.startsAt)} à ${TIME.format(first.endsAt)}`;
  const clash =
    first.personId === null
      ? `La salle ${name(first.roomId)} est déjà occupée par une autre soutenance ${when}.`
      : `${name(first.personId)} est déjà attendu à une autre soutenance ${when}, salle ${name(first.roomId)}.`;
  const more = count > 1 ? ` Conflits relevés : ${count}.` : '';
  return `${clash}${more} Choisissez une autre plage ou un autre jury.`;
}
