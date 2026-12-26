import { describe, expect, it } from 'vitest';
import { overlaps, seatsOf, type Booking } from './conflict-rules.js';
import {
  proposeSchedule,
  type PlanFile,
  type PlanInput,
  type PlanSlot,
  type Proposal,
} from './proposal-rules.js';
import type { TimeRange } from './slot-rules.js';

const now = new Date('2026-12-06T10:00:00Z');
const at = (time: string) => new Date(`2027-06-20T${time}:00+01:00`);

const file = (studentId: string, supervisorId: string, change?: Partial<PlanFile>): PlanFile => ({
  id: `file-${studentId}`,
  studentId,
  supervisorId,
  subjectTitle: `Sujet de ${studentId}`,
  isComplete: true,
  hasDefense: false,
  ...change,
});

const slot = (roomId: string, from: string, to: string): PlanSlot => ({
  id: `${roomId}-${from}`,
  roomId,
  startsAt: at(from),
  endsAt: at(to),
  isTaken: false,
});

/** Une soutenance existante qui occupe ces personnes. */
function taken(from: string, to: string, ...ids: string[]): Booking & { isThisYear: boolean } {
  return {
    defenseId: `taken-${from}-${ids.join()}`,
    roomId: 'sal-autre',
    startsAt: at(from),
    endsAt: at(to),
    seats: ids.map((personId) => ({ personId, role: 'member' as const })),
    isThisYear: false,
  };
}

const morning = slot('a', '09:00', '10:30');
const late = slot('a', '10:30', '12:00');

const input = (change: Partial<PlanInput>): PlanInput => ({
  now,
  files: [file('s1', 'e1')],
  slots: [morning, late],
  defenses: [],
  pool: ['t1', 't2', 't3', 't4'],
  ...change,
});

const lines = ({ proposals }: Proposal) =>
  proposals.map((line) => ({
    student: line.studentId,
    slot: line.slot.id,
    jury: line.examiners.map((examiner) => examiner.teacherId).join('+'),
  }));
const reasons = ({ unplaced }: Proposal) =>
  Object.fromEntries(unplaced.map((entry) => [entry.studentId, entry.reason]));

describe('proposition de planning', () => {
  it('prend la première plage, les deux moins chargés, le président par identifiant', () => {
    const result = proposeSchedule(input({ slots: [late, morning], pool: ['t3', 't1', 't2'] }));
    expect(result).toEqual({
      proposals: [
        {
          assignmentId: 'file-s1',
          studentId: 's1',
          supervisorId: 'e1',
          subjectTitle: 'Sujet de s1',
          slot: morning,
          examiners: [
            { teacherId: 't1', role: 'president' },
            { teacherId: 't2', role: 'member' },
          ],
        },
      ],
      unplaced: [],
    });
  });

  const load = (...ids: string[]) => ({ ...taken('07:00', '08:00', ...ids), isThisYear: true });

  it('choisit d’après la charge de l’année, encadrements compris', () => {
    const result = proposeSchedule(input({ defenses: [load('t1'), load('t1', 't2')] }));
    expect(lines(result)).toMatchObject([{ jury: 't3+t4' }]);
  });

  it('ne compte pas la charge des années passées', () => {
    const old = taken('07:00', '08:00', 't1', 't2');
    expect(lines(proposeSchedule(input({ defenses: [old] })))).toMatchObject([{ jury: 't1+t2' }]);
  });

  it('fait présider celui qui a le moins présidé', () => {
    const chaired = { ...load('t1'), seats: [{ personId: 't1', role: 'president' as const }] };
    const other = load('t2');
    const result = proposeSchedule(input({ pool: ['t1', 't2'], defenses: [chaired, other] }));
    expect(lines(result)).toMatchObject([{ jury: 't2+t1' }]);
  });

  it.each([
    ['l’étudiant', 's1'],
    ['l’encadrant', 'e1'],
  ])('passe à la plage suivante si %s est pris', (_name, personId) => {
    const result = proposeSchedule(input({ defenses: [taken('08:00', '09:30', personId)] }));
    expect(lines(result)).toMatchObject([{ slot: late.id }]);
  });

  it('remplace un examinateur pris plutôt que de sauter la plage', () => {
    const result = proposeSchedule(input({ defenses: [taken('09:30', '11:00', 't1')] }));
    expect(lines(result)).toMatchObject([{ slot: morning.id, jury: 't2+t3' }]);
  });

  it('entre deux soutenances qui se suivent, la plage est libre', () => {
    const everyone = ['s1', 'e1', 't1', 't2'];
    const result = proposeSchedule(
      input({
        slots: [morning],
        pool: ['t1', 't2'],
        defenses: [taken('07:30', '09:00', ...everyone), taken('10:30', '12:00', ...everyone)],
      }),
    );
    expect(result.proposals).toHaveLength(1);
  });

  it('une minute de chevauchement suffit à exclure un examinateur', () => {
    const result = proposeSchedule(
      input({ slots: [morning], pool: ['t1', 't2'], defenses: [taken('10:29', '12:00', 't1')] }),
    );
    expect(reasons(result)).toEqual({ s1: 'not_enough_examiners' });
  });

  const twoRooms = [morning, slot('b', '09:00', '10:30'), late];

  it('ne met jamais un encadrant dans deux salles à la fois', () => {
    const result = proposeSchedule(
      input({ files: [file('s1', 'e1'), file('s2', 'e1')], slots: twoRooms }),
    );
    expect(lines(result).map((line) => line.slot)).toEqual([morning.id, late.id]);
  });

  it('ne met jamais un examinateur dans deux salles à la fois', () => {
    const result = proposeSchedule(
      input({ files: [file('s1', 'e1'), file('s2', 'e2')], slots: twoRooms, pool: ['t1', 't2'] }),
    );
    expect(lines(result).map((line) => line.slot)).toEqual([morning.id, late.id]);
  });

  it('utilise deux salles en même temps quand les personnes diffèrent', () => {
    const result = proposeSchedule(
      input({ files: [file('s2', 'e2'), file('s1', 'e1')], slots: twoRooms }),
    );
    expect(lines(result)).toEqual([
      { student: 's1', slot: 'a-09:00', jury: 't1+t2' },
      { student: 's2', slot: 'b-09:00', jury: 't3+t4' },
    ]);
  });

  it('n’appelle jamais l’encadrant comme examinateur', () => {
    const result = proposeSchedule(input({ pool: ['e1', 't1', 't2'] }));
    expect(lines(result)).toMatchObject([{ jury: 't1+t2' }]);
    expect(reasons(proposeSchedule(input({ pool: ['e1', 't1'] })))).toEqual({
      s1: 'not_enough_examiners',
    });
  });

  it('ignore les plages passées, commencées ou prises', () => {
    const past = { ...slot('a', '09:00', '10:30'), id: 'past', startsAt: new Date(0) };
    const started = { ...past, id: 'started', startsAt: now };
    const busy = { ...morning, isTaken: true };
    const result = proposeSchedule(input({ slots: [past, started, busy, late] }));
    expect(lines(result)).toMatchObject([{ slot: late.id }]);
  });

  it('dit pourquoi un dossier n’est pas placé', () => {
    const result = proposeSchedule(
      input({
        files: [
          file('incomplet', 'e1', { isComplete: false }),
          file('programme', 'e1', { hasDefense: true }),
          file('occupe', 'e5'),
          file('seul', 'e6'),
        ],
        pool: ['t1'],
        defenses: [taken('09:00', '12:00', 'occupe')],
      }),
    );
    expect(result.proposals).toEqual([]);
    expect(reasons(result)).toEqual({
      incomplet: 'file_incomplete',
      programme: 'defense_exists',
      occupe: 'no_slot',
      seul: 'not_enough_examiners',
    });
  });

  it('répartit les jurys et les présidences sur les enseignants', () => {
    const files = [0, 1, 2, 3, 4, 5].map((i) => file(`s${i}`, `e${i}`));
    const slots = files.map((_, i) => slot('a', `${10 + i}:00`, `${11 + i}:00`));
    const pool = ['t1', 't2', 't3', 't4', 't5'];
    const examiners = proposeSchedule(input({ files, slots, pool })).proposals.flatMap(
      (line) => line.examiners,
    );
    expect(examiners).toHaveLength(12);
    for (const teacher of pool) {
      const seats = examiners.filter((examiner) => examiner.teacherId === teacher);
      expect([2, 3]).toContain(seats.length);
      expect(seats.filter((seat) => seat.role === 'president').length).toBeLessThanOrEqual(2);
    }
  });

  it('alterne la présidence entre deux enseignants', () => {
    const files = [0, 1, 2, 3].map((i) => file(`s${i}`, `e${i}`));
    const slots = files.map((_, i) => slot('a', `${10 + i}:00`, `${11 + i}:00`));
    const result = proposeSchedule(input({ files, slots, pool: ['a', 'b'] }));
    expect(lines(result).map((line) => line.jury)).toEqual(['a+b', 'b+a', 'a+b', 'b+a']);
  });
});

/** Générateur à graine fixe (mulberry32) : un échec se rejoue à l'identique. */
function random(seed: number): (limit: number) => number {
  let state = seed;
  return (limit) => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return (((t ^ (t >>> 14)) >>> 0) % 1_000_003) % limit;
  };
}

function randomPlanning(next: (limit: number) => number): PlanInput {
  const times = (count: number) => Array.from({ length: count }, (_, i) => i);
  const half = (step: number) =>
    `${String(8 + Math.floor(step / 2)).padStart(2, '0')}:${step % 2 ? '30' : '00'}`;
  const pool = times(next(8)).map((i) => `t${i}`);
  const people = ['e0', 'e1', 'e2', 's0', ...pool];
  const someone = () => people[next(people.length)] ?? 'e0';
  return input({
    files: times(1 + next(12)).map((i) =>
      file(`s${i}`, `e${next(3)}`, { isComplete: next(10) > 0 }),
    ),
    slots: times(next(14)).map((i) => {
      const start = next(10);
      const room = ['a', 'b', 'c'][i % 3] ?? 'a';
      return {
        ...slot(room, half(start), half(start + 1 + next(3))),
        id: `slot-${i}`,
        isTaken: next(6) === 0,
      };
    }),
    defenses: times(next(6)).map(() => {
      const start = next(10);
      return taken(half(start), half(start + 2), someone(), someone());
    }),
    pool,
  });
}

/** Vérifie, sans le code de la proposition, les règles de la programmation sur chaque ligne. */
function checkRules({ files, slots, defenses, pool }: PlanInput, result: Proposal): void {
  const busy: { personId: string; range: TimeRange }[] = defenses.flatMap((defense) =>
    defense.seats.map(({ personId }) => ({ personId, range: defense })),
  );
  const used = new Set<string>();
  for (const line of result.proposals) {
    expect(slots.find((s) => s.id === line.slot.id)?.isTaken).toBe(false);
    expect(used.has(line.slot.id)).toBe(false);
    used.add(line.slot.id);
    expect(line.examiners.map((examiner) => examiner.role)).toEqual(['president', 'member']);
    const seats = seatsOf(line);
    expect(new Set(seats.map((seat) => seat.personId)).size).toBe(4);
    for (const examiner of line.examiners) expect(pool).toContain(examiner.teacherId);
    for (const { personId } of seats) {
      const clash = busy.some((b) => b.personId === personId && overlaps(b.range, line.slot));
      expect(clash, `${personId} à deux soutenances`).toBe(false);
    }
    busy.push(...seats.map(({ personId }) => ({ personId, range: line.slot })));
  }
  const seen = [...result.proposals, ...result.unplaced].map((entry) => entry.assignmentId);
  expect(seen.sort()).toEqual(files.map((f) => f.id).sort());
}

describe('plannings tirés au hasard', () => {
  it('aucune ligne proposée n’enfreint une règle', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const planning = randomPlanning(random(seed));
      checkRules(planning, proposeSchedule(planning));
    }
  });

  it('donne la même proposition quel que soit l’ordre des données', () => {
    const next = random(7);
    const shuffled = <T>(items: readonly T[]) =>
      items
        .map((item) => ({ item, key: next(1000) }))
        .sort((a, b) => a.key - b.key)
        .map(({ item }) => item);
    for (let seed = 1; seed <= 40; seed++) {
      const planning = randomPlanning(random(seed));
      const reordered = {
        ...planning,
        files: shuffled(planning.files),
        slots: shuffled(planning.slots),
        defenses: shuffled(planning.defenses),
        pool: shuffled(planning.pool),
      };
      expect(proposeSchedule(reordered)).toEqual(proposeSchedule(planning));
    }
  });
});
