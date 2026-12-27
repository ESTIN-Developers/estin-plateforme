import type { FieldError } from '@estin/shell-errors';
import { BodyReader } from '../common/body.js';
import { validationFailed } from '../common/errors.js';

/** scheduled → held → report_submitted → archived */
export const DEFENSE_STATUSES = ['scheduled', 'held', 'report_submitted', 'archived'] as const;
export type DefenseStatus = (typeof DEFENSE_STATUSES)[number];

export const isDefenseStatus = (value: string): value is DefenseStatus =>
  (DEFENSE_STATUSES as readonly string[]).includes(value);

const EXAMINER_ROLES = ['president', 'member'] as const;
export type ExaminerRole = (typeof EXAMINER_ROLES)[number];

export interface Examiner {
  teacherId: string;
  role: ExaminerRole;
}

/**
 * L'arrêté n°992 du 1er août 2022 fixe un jury de trois : l'encadrant, membre de droit qui ne préside
 * jamais, et deux examinateurs dont un président.
 */
const EXAMINER_COUNT = 2;
const TEACHER_ID = /^ens-[0-9]{4}$/;

/** Ordre des octets, le même quel que soit le serveur. */
export const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export const presidentFirst = (examiners: readonly Examiner[]): Examiner[] =>
  [...examiners].sort(
    (a, b) =>
      Number(b.role === 'president') - Number(a.role === 'president') ||
      byText(a.teacherId, b.teacherId),
  );

/** Les mêmes enseignants avec les mêmes rôles, dans n'importe quel ordre. */
export const isSameJury = (a: readonly Examiner[], b: readonly Examiner[]) =>
  a.length === b.length &&
  a.every((one) => b.some((two) => two.teacherId === one.teacherId && two.role === one.role));

/** Valeur d'un champ que `BodyReader` ne sait pas lire. */
export const bodyField = (body: unknown, name: string): unknown =>
  typeof body === 'object' && body !== null ? Reflect.get(body, name) : undefined;

interface ExaminerEntry {
  teacherId: string;
  role: string;
}

const isEntry = (value: unknown): value is ExaminerEntry =>
  typeof value === 'object' &&
  value !== null &&
  Object.keys(value).every((key) => key === 'teacherId' || key === 'role') &&
  typeof bodyField(value, 'teacherId') === 'string' &&
  typeof bodyField(value, 'role') === 'string';

const isExaminer = (entry: ExaminerEntry): entry is Examiner =>
  TEACHER_ID.test(entry.teacherId) && (EXAMINER_ROLES as readonly string[]).includes(entry.role);

/** Les examinateurs demandés, ou la première règle qu'ils enfreignent. */
export function parseExaminers(value: unknown): Examiner[] | FieldError {
  const broken = (rule: string, message: string) => ({ path: 'examiners', rule, message });
  if (value === undefined || value === null) {
    return broken('REQUIRED', 'Choisissez les deux examinateurs.');
  }
  if (!Array.isArray(value) || !value.every(isEntry)) {
    return broken('TYPE', 'Chaque examinateur est décrit par `teacherId` et `role`.');
  }
  if (value.length !== EXAMINER_COUNT) {
    return broken(
      'EXAMINER_COUNT',
      "Choisissez deux examinateurs : avec l'encadrant, membre de droit, ils forment le jury.",
    );
  }
  if (!value.every(isExaminer)) {
    return broken('NOT_ALLOWED', 'Un examinateur est un enseignant, président ou membre.');
  }
  if (new Set(value.map((examiner) => examiner.teacherId)).size < value.length) {
    return broken('DUPLICATE_EXAMINER', 'Choisissez deux enseignants différents.');
  }
  if (value.filter((examiner) => examiner.role === 'president').length !== 1) {
    return broken('ONE_PRESIDENT', 'Désignez un seul président parmi les deux examinateurs.');
  }
  return value;
}

/** Ce que le référentiel et le dossier permettent de vérifier sur des examinateurs bien formés. */
export function juryErrors(
  jury: { supervisorId: string; examiners: readonly Examiner[] },
  teachers: ReadonlyMap<string, { active: boolean }>,
): FieldError[] {
  if (jury.examiners.some((examiner) => examiner.teacherId === jury.supervisorId)) {
    return [
      {
        path: 'examiners',
        rule: 'SUPERVISOR_MEMBER_BY_RIGHT',
        message: "L'encadrant est déjà membre du jury de droit. Choisissez un autre examinateur.",
      },
    ];
  }
  if (jury.examiners.some((examiner) => !teachers.get(examiner.teacherId)?.active)) {
    return [
      {
        path: 'examiners',
        rule: 'NOT_ACTIVE_TEACHER',
        message: 'Un examinateur doit être un enseignant en activité.',
      },
    ];
  }
  return [];
}

function requiredText(reader: BodyReader, path: string): string {
  const value = reader.text(path);
  if (value === '') {
    reader.errors.push({ path, rule: 'REQUIRED', message: 'Ce champ est obligatoire.' });
  }
  return value;
}

/** À lire en dernier : lève aussi les erreurs déjà relevées par `reader`. */
function finishWithExaminers(reader: BodyReader, body: unknown): Examiner[] {
  const examiners = parseExaminers(bodyField(body, 'examiners'));
  if (!Array.isArray(examiners)) throw validationFailed([...reader.errors, examiners]);
  reader.done();
  return examiners;
}

export function readSchedule(body: unknown) {
  const reader = new BodyReader(body, ['assignmentId', 'slotId', 'examiners']);
  return {
    assignmentId: requiredText(reader, 'assignmentId'),
    slotId: requiredText(reader, 'slotId'),
    examiners: finishWithExaminers(reader, body),
  };
}

export function readReschedule(body: unknown) {
  const reader = new BodyReader(body, ['slotId', 'examiners']);
  return {
    slotId: requiredText(reader, 'slotId'),
    examiners: finishWithExaminers(reader, body),
  };
}
