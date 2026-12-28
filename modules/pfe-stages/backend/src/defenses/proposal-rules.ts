import { BodyReader } from '../common/body.js';
import { bodyField, byText, type Examiner } from './defense-rules.js';
import { overlaps, seatsOf, type Booking, type Seat } from './conflict-rules.js';
import type { SlotContent, TimeRange } from './slot-rules.js';

const LIMITS = { assignmentIds: 500, slotIds: 500, teacherIds: 200 } as const;

/** `null` : le choix par défaut. */
export type ProposalRequest = Record<keyof typeof LIMITS, string[] | null>;

export function readProposal(body: unknown): ProposalRequest {
  const reader = new BodyReader(body ?? {}, Object.keys(LIMITS));
  const list = (path: keyof typeof LIMITS): string[] | null => {
    const value = bodyField(body, path);
    if (value === undefined || value === null) return null;
    const ids = reader.texts(path);
    const broken = (rule: string, message: string) => reader.errors.push({ path, rule, message });
    if (ids.length === 0) {
      broken('MIN_LENGTH', 'Choisissez au moins un élément, ou retirez ce champ.');
    } else if (ids.length > LIMITS[path]) {
      broken('MAXIMUM', `${LIMITS[path]} éléments au maximum.`);
    } else if (new Set(ids).size < ids.length) {
      broken('DUPLICATE', 'Un élément est répété.');
    }
    return ids;
  };
  const request = {
    assignmentIds: list('assignmentIds'),
    slotIds: list('slotIds'),
    teacherIds: list('teacherIds'),
  };
  reader.done();
  return request;
}

/** Un dossier de PFE à placer. */
export interface PlanFile {
  id: string;
  studentId: string;
  supervisorId: string;
  subjectTitle: string;
  isComplete: boolean;
  hasDefense: boolean;
}

export interface PlanSlot extends SlotContent {
  id: string;
  isTaken: boolean;
}

export interface PlanInput {
  now: Date;
  files: readonly PlanFile[];
  slots: readonly PlanSlot[];
  /** Soutenances déjà programmées ; `isThisYear` : elles comptent dans la charge des enseignants. */
  defenses: readonly (Booking & { isThisYear: boolean })[];
  /** Enseignants parmi lesquels choisir les examinateurs. */
  pool: readonly string[];
}

export type UnplacedReason =
  'file_incomplete' | 'defense_exists' | 'no_slot' | 'not_enough_examiners';

interface FileSummary {
  studentId: string;
  subjectTitle: string;
}

export interface ProposedDefense extends FileSummary {
  assignmentId: string;
  supervisorId: string;
  slot: PlanSlot;
  /** Le président d'abord. */
  examiners: Examiner[];
}

export interface Proposal {
  proposals: ProposedDefense[];
  unplaced: (FileSummary & { assignmentId: string; reason: UnplacedReason })[];
}

const count = (tally: Map<string, number>, id: string) => tally.set(id, (tally.get(id) ?? 0) + 1);

/** Qui est pris quand, et combien de jurys et de présidences chacun a cette année. */
class Planning {
  private readonly busy = new Map<string, TimeRange[]>();
  private readonly loads = new Map<string, number>();
  private readonly chairs = new Map<string, number>();

  occupy(seats: readonly Seat[], range: TimeRange): void {
    for (const { personId } of seats) {
      const ranges = this.busy.get(personId);
      if (ranges) ranges.push(range);
      else this.busy.set(personId, [range]);
    }
  }

  tally(seats: readonly Seat[]): void {
    for (const { personId, role } of seats) {
      if (role !== 'student') count(this.loads, personId);
      if (role === 'president') count(this.chairs, personId);
    }
  }

  isFree(personId: string, range: TimeRange): boolean {
    return !this.busy.get(personId)?.some((taken) => overlaps(taken, range));
  }

  loadOf(personId: string): number {
    return this.loads.get(personId) ?? 0;
  }

  chairsOf(personId: string): number {
    return this.chairs.get(personId) ?? 0;
  }
}

/**
 * Propose un planning (PFE-28), sans rien écrire : glouton et déterministe. Les dossiers sont pris
 * par étudiant ; chacun reçoit la première plage libre où l'étudiant, l'encadrant et deux
 * examinateurs sont disponibles. Les deux moins chargés sont choisis, et préside celui qui a le moins
 * présidé. Les plages vont par début, puis salle. Chaque ligne respecte les règles de la
 * programmation, les autres lignes comprises.
 */
export function proposeSchedule({ now, files, slots, defenses, pool }: PlanInput): Proposal {
  const planning = new Planning();
  for (const defense of defenses) {
    planning.occupy(defense.seats, defense);
    if (defense.isThisYear) planning.tally(defense.seats);
  }
  const available = slots
    .filter((slot) => !slot.isTaken && slot.startsAt > now)
    .sort(
      (a, b) =>
        a.startsAt.getTime() - b.startsAt.getTime() ||
        byText(a.roomId, b.roomId) ||
        byText(a.id, b.id),
    );
  const used = new Set<string>();

  const place = (file: PlanFile): ProposedDefense | UnplacedReason => {
    const candidates = [...new Set(pool)]
      .filter((id) => id !== file.supervisorId)
      .sort((a, b) => planning.loadOf(a) - planning.loadOf(b) || byText(a, b));
    let reason: UnplacedReason = 'no_slot';
    for (const slot of available) {
      const suits =
        !used.has(slot.id) &&
        planning.isFree(file.studentId, slot) &&
        planning.isFree(file.supervisorId, slot);
      if (!suits) continue;
      reason = 'not_enough_examiners';
      const [first, second] = candidates.filter((id) => planning.isFree(id, slot));
      if (first === undefined || second === undefined) continue;
      const chaired = planning.chairsOf(second) - planning.chairsOf(first);
      const swap = chaired < 0 || (chaired === 0 && second < first);
      const examiners: Examiner[] = [
        { teacherId: swap ? second : first, role: 'president' },
        { teacherId: swap ? first : second, role: 'member' },
      ];
      const seats = seatsOf({ ...file, examiners });
      used.add(slot.id);
      planning.occupy(seats, slot);
      planning.tally(seats);
      const { id: assignmentId, studentId, supervisorId, subjectTitle } = file;
      return { assignmentId, studentId, supervisorId, subjectTitle, slot, examiners };
    }
    return reason;
  };

  const result: Proposal = { proposals: [], unplaced: [] };
  const ordered = [...files].sort((a, b) => byText(a.studentId, b.studentId) || byText(a.id, b.id));
  for (const file of ordered) {
    const outcome = !file.isComplete
      ? 'file_incomplete'
      : file.hasDefense
        ? 'defense_exists'
        : place(file);
    if (typeof outcome === 'string') {
      const { id: assignmentId, studentId, subjectTitle } = file;
      result.unplaced.push({ assignmentId, studentId, subjectTitle, reason: outcome });
    } else {
      result.proposals.push(outcome);
    }
  }
  return result;
}
