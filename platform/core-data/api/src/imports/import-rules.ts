import type { CsvRow } from './csv.js';
import { readStudentDraft, type StudentWrite } from '../students/student-rules.js';

export const IMPORT_HEADERS = [
  'registrationNumber',
  'lastName',
  'firstName',
  'lastNameAr',
  'firstNameAr',
  'sex',
  'birthDate',
  'birthPlace',
  'institutionalEmail',
  'entryYear',
  'academicYearId',
  'cohortId',
  'groupId',
  'status',
] as const;

export const IMPORT_REQUIRED_HEADERS = [
  'registrationNumber',
  'lastName',
  'firstName',
  'sex',
  'birthDate',
  'birthPlace',
  'institutionalEmail',
  'entryYear',
  'academicYearId',
  'cohortId',
  'groupId',
  'status',
] as const;

export const IMPORT_MODES = ['partial', 'atomic'] as const;
export type ImportModeValue = (typeof IMPORT_MODES)[number];

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 5000;
export const IMPORT_JOB_PATTERN = /^imp-[0-9]{4}$/;

export interface ImportRowError {
  readonly line: number;
  readonly column: string;
  readonly code: string;
  readonly message: string;
}

export interface ImportReport {
  readonly id: string;
  readonly fileName: string;
  readonly dryRun: boolean;
  readonly mode: ImportModeValue;
  readonly status: 'pending' | 'completed' | 'failed';
  readonly totalRows: number;
  readonly createdRows: number;
  readonly updatedRows: number;
  readonly skippedRows: number;
  readonly errorCount: number;
  readonly errors: readonly ImportRowError[];
  readonly createdAt: string;
  readonly finishedAt: string | null;
}

export interface ImportRowDraft {
  readonly line: number;
  readonly input?: StudentWrite;
  readonly errors: readonly ImportRowError[];
}

function mapRule(rule: string): string {
  if (rule === 'REQUIRED') {
    return 'REQUIRED';
  }
  if (rule === 'NOT_ALLOWED') {
    return 'NOT_ALLOWED';
  }
  return 'FORMAT';
}

function columnFromPath(path: string): string {
  const segment = path.split('.').at(-1) ?? '';
  return segment === 'body' ? '' : segment;
}

function value(values: Readonly<Record<string, string>>, name: string): string {
  return values[name]?.trim() ?? '';
}

function optional(
  target: Record<string, unknown>,
  values: Readonly<Record<string, string>>,
  name: string,
): void {
  const current = value(values, name);
  if (current !== '') {
    target[name] = current;
  }
}

export function parseImportRow(row: CsvRow): ImportRowDraft {
  const values = row.values;
  const payload: Record<string, unknown> = {};

  for (const name of IMPORT_REQUIRED_HEADERS) {
    if (name === 'entryYear' || name === 'academicYearId' || name === 'cohortId') {
      continue;
    }
    if (name === 'groupId' || name === 'status') {
      continue;
    }
    optional(payload, values, name);
  }
  optional(payload, values, 'lastNameAr');
  optional(payload, values, 'firstNameAr');

  const entryYear = value(values, 'entryYear');
  if (entryYear !== '') {
    payload.entryYear = /^\d+$/.test(entryYear) ? Number(entryYear) : entryYear;
  }

  const enrollment: Record<string, string> = {};
  for (const name of ['academicYearId', 'cohortId', 'groupId', 'status'] as const) {
    const current = value(values, name);
    if (current !== '') {
      enrollment[name] = current;
    }
  }
  payload.enrollment = enrollment;

  const draft = readStudentDraft(payload, 'create');
  return {
    line: row.line,
    ...(draft.errors.length === 0 ? { input: draft.input } : {}),
    errors: draft.errors.map((error) => ({
      line: row.line,
      column: columnFromPath(error.path),
      code: mapRule(error.rule),
      message: error.message,
    })),
  };
}
