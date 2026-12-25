import { describe, expect, it } from 'vitest';
import {
  conflictMessage,
  findConflicts,
  seatsOf,
  type Booking,
  type ConflictKind,
  type People,
  type SeatRole,
} from './conflict-rules.js';

/** Heure d'Alger (UTC+1) du 20 juin 2027. */
const at = (time: string) => new Date(`2027-06-20T${time}:00+01:00`);

function people(
  studentId: string,
  supervisorId: string,
  president: string,
  member: string,
): People {
  return {
    studentId,
    supervisorId,
    examiners: [
      { teacherId: president, role: 'president' },
      { teacherId: member, role: 'member' },
    ],
  };
}

function booking(
  defenseId: string,
  roomId: string,
  from: string,
  to: string,
  who: People,
): Booking {
  return { defenseId, roomId, startsAt: at(from), endsAt: at(to), seats: seatsOf(who) };
}

// La soutenance X : amphi A, 9 h – 10 h 30.
const X = booking('x', 'sal-amphi-a', '09:00', '10:30', people('sx', 'ex', 'px', 'mx'));

const wanted = (who: People, from = '10:00', to = '11:30', roomId = 'sal-b101') => ({
  roomId,
  startsAt: at(from),
  endsAt: at(to),
  seats: seatsOf(who),
});
const free = people('s1', 'e1', 'j1', 'j2');

describe('conflits de planning', () => {
  const thereAs: [string, SeatRole][] = [
    ['sx', 'student'],
    ['ex', 'supervisor'],
    ['px', 'president'],
    ['mx', 'member'],
  ];
  const hereAs: [string, ConflictKind, (id: string) => People][] = [
    ['étudiant', 'student', (id) => ({ ...free, studentId: id })],
    ['encadrant', 'supervisor', (id) => ({ ...free, supervisorId: id })],
    ['président', 'jury', (id) => people('s1', 'e1', id, 'j2')],
    ['membre', 'jury', (id) => people('s1', 'e1', 'j1', id)],
  ];
  const pairs = hereAs.flatMap(([label, kind, place]) =>
    thereAs.map(([id, role]) => ({ label, kind, who: place(id), id, role })),
  );

  it.each(pairs)('$label ici, $role là-bas', ({ kind, who, id, role }) => {
    expect(findConflicts(wanted(who), [X])).toEqual([
      {
        kind,
        personId: id,
        role,
        defenseId: 'x',
        roomId: 'sal-amphi-a',
        startsAt: at('09:00'),
        endsAt: at('10:30'),
      },
    ]);
  });

  const sameJury = people('s1', 'ex', 'px', 'mx');
  it.each([
    ['commence à la fin de l’autre', '10:30', '12:00', 0],
    ['finit au début de l’autre', '07:30', '09:00', 0],
    ['déborde d’une minute sur la fin', '10:29', '12:00', 3],
    ['déborde d’une minute sur le début', '07:30', '09:01', 3],
    ['est contenue dans l’autre', '09:30', '10:00', 3],
    ['contient l’autre', '08:00', '12:00', 3],
  ])('une plage qui %s', (_name, from, to, conflicts) => {
    expect(findConflicts(wanted(sameJury, from, to), [X])).toHaveLength(conflicts);
  });

  it('signale la salle d’abord, puis chaque personne une fois par soutenance', () => {
    const conflicts = findConflicts(wanted(X_PEOPLE, '09:00', '10:30', 'sal-amphi-a'), [X]);
    expect(conflicts.map((c) => [c.kind, c.personId])).toEqual([
      ['room', null],
      ['supervisor', 'ex'],
      ['jury', 'mx'],
      ['jury', 'px'],
      ['student', 'sx'],
    ]);
    expect(conflicts[0]).toMatchObject({ role: null, defenseId: 'x' });
  });

  it('classe les conflits de deux soutenances par début', () => {
    const later = booking('a', 'sal-b102', '10:30', '12:00', people('sy', 'ey', 'py', 'q'));
    const conflicts = findConflicts(wanted(people('s1', 'e1', 'px', 'q'), '10:00', '11:00'), [
      later,
      X,
    ]);
    expect(conflicts.map((c) => [c.defenseId, c.personId])).toEqual([
      ['x', 'px'],
      ['a', 'q'],
    ]);
  });

  it('nomme une personne présente deux fois là-bas avec son rôle le plus fort', () => {
    const odd = booking('y', 'sal-b102', '10:00', '11:00', people('sy', 'ex', 'ex', 'mx'));
    expect(findConflicts(wanted(people('s1', 'e1', 'ex', 'j2')), [odd])).toMatchObject([
      { personId: 'ex', role: 'supervisor' },
    ]);
  });
});

const X_PEOPLE = people('sx', 'ex', 'px', 'mx');

describe('message d’un conflit', () => {
  const names = new Map([
    ['px', 'Dr Amine Cherif'],
    ['sal-amphi-a', 'Amphithéâtre A'],
  ]);
  const [person] = findConflicts(wanted(people('s1', 'e1', 'px', 'j2')), [X]);
  const [room] = findConflicts(wanted(free, '09:00', '10:30', 'sal-amphi-a'), [X]);

  it('nomme la personne, les heures d’Alger et la salle', () => {
    expect(person && conflictMessage(person, 1, names)).toBe(
      'Dr Amine Cherif est déjà attendu à une autre soutenance le 20/06/2027 de 09:00 à 10:30, salle Amphithéâtre A. Choisissez une autre plage ou un autre jury.',
    );
  });

  it('nomme la salle prise et annonce les autres conflits', () => {
    expect(room && conflictMessage(room, 3, names)).toBe(
      'La salle Amphithéâtre A est déjà occupée par une autre soutenance le 20/06/2027 de 09:00 à 10:30. Conflits relevés : 3. Choisissez une autre plage ou un autre jury.',
    );
  });

  it('reprend l’identifiant quand le référentiel ne connaît pas le nom', () => {
    expect(person && conflictMessage(person, 1, new Map())).toMatch(/^px .*salle sal-amphi-a\./);
  });
});
