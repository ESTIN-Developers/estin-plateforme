import { CORE_DATA_ID_PATTERNS } from '@estin/core-data-contracts';
import type { FieldError } from '@estin/shell-errors';
import { invalidFields } from '../common/errors.js';
import { PayloadReader } from '../common/validation.js';

export const LEVELS = ['1CP', '2CP', '1CS', '2CS', '3CS'] as const;
export const STUDENT_STATUSES = ['enrolled', 'suspended', 'withdrawn', 'graduated'] as const;
export const SEXES = ['F', 'M'] as const;
export const SORTS = [
  'lastName',
  '-lastName',
  'registrationNumber',
  '-registrationNumber',
  'id',
  '-id',
] as const;

export const STUDENT_FIELDS = [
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
  'enrollment',
] as const;

export const ENROLLMENT_FIELDS = ['academicYearId', 'cohortId', 'groupId', 'status'] as const;

export const REGISTRATION_NUMBER = {
  pattern: /^[0-9]{4}-[0-9]{4}$/,
  patternMessage: 'Le matricule doit être au format AAAA-NNNN.',
  maxLength: 9,
} as const;

export type StudentStatusValue = (typeof STUDENT_STATUSES)[number];
export type SexValue = (typeof SEXES)[number];

export interface EnrollmentWrite {
  readonly academicYearId: string;
  readonly cohortId: string;
  readonly groupId: string;
  readonly status: StudentStatusValue;
}

export interface StudentWrite {
  readonly registrationNumber?: string;
  readonly lastName?: string;
  readonly firstName?: string;
  readonly lastNameAr?: string;
  readonly firstNameAr?: string;
  readonly sex?: SexValue;
  readonly birthDate?: Date;
  readonly birthPlace?: string;
  readonly institutionalEmail?: string;
  readonly entryYear?: number;
  readonly enrollment?: EnrollmentWrite;
}

export function readEnrollment(
  reader: PayloadReader,
  required: boolean,
): EnrollmentWrite | undefined {
  const sub = reader.object('enrollment', ENROLLMENT_FIELDS, required);
  if (sub === undefined) {
    return undefined;
  }
  const enrollment: EnrollmentWrite = {
    academicYearId: sub.requiredString('academicYearId', {
      pattern: CORE_DATA_ID_PATTERNS.academicYear,
      patternMessage: "L'identifiant d'année universitaire est invalide.",
    }),
    cohortId: sub.requiredString('cohortId', {
      pattern: CORE_DATA_ID_PATTERNS.cohort,
      patternMessage: "L'identifiant de promotion est invalide.",
    }),
    groupId: sub.requiredString('groupId', {
      pattern: CORE_DATA_ID_PATTERNS.group,
      patternMessage: "L'identifiant de groupe est invalide.",
    }),
    status: sub.requiredEnum('status', STUDENT_STATUSES),
  };
  reader.absorb(sub);
  return enrollment;
}

export interface StudentDraft {
  readonly input: StudentWrite;
  readonly errors: readonly FieldError[];
}

export function readStudentDraft(body: unknown, mode: 'create' | 'update'): StudentDraft {
  const create = mode === 'create';
  const reader = new PayloadReader(body, STUDENT_FIELDS);

  const registrationNumber = create
    ? reader.requiredString('registrationNumber', REGISTRATION_NUMBER)
    : reader.optionalString('registrationNumber', REGISTRATION_NUMBER);
  const lastName = create
    ? reader.requiredString('lastName', { maxLength: 100 })
    : reader.optionalString('lastName', { maxLength: 100 });
  const firstName = create
    ? reader.requiredString('firstName', { maxLength: 100 })
    : reader.optionalString('firstName', { maxLength: 100 });
  const lastNameAr = reader.optionalString('lastNameAr', { maxLength: 100 });
  const firstNameAr = reader.optionalString('firstNameAr', { maxLength: 100 });
  const sex = create ? reader.requiredEnum('sex', SEXES) : reader.optionalEnum('sex', SEXES);
  const birthDate = create
    ? reader.date('birthDate', { required: true })
    : reader.date('birthDate');
  const birthPlace = create
    ? reader.requiredString('birthPlace', { maxLength: 100 })
    : reader.optionalString('birthPlace', { maxLength: 100 });
  const institutionalEmail = create
    ? reader.requiredString('institutionalEmail', { email: true, maxLength: 254 })
    : reader.optionalString('institutionalEmail', { email: true, maxLength: 254 });
  const entryYear = reader.integer('entryYear', {
    required: create,
    min: 2000,
    max: 2100,
  });
  const enrollment = readEnrollment(reader, create);

  if (
    registrationNumber !== undefined &&
    registrationNumber.length === 9 &&
    entryYear !== undefined &&
    registrationNumber.slice(0, 4) !== String(entryYear)
  ) {
    reader.fail(
      'entryYear',
      'FORMAT',
      "L'année d'entrée doit correspondre aux 4 premiers chiffres du matricule.",
    );
  }

  if (!create) {
    reader.requireNonEmpty();
  }

  return {
    input: {
      ...(registrationNumber === undefined || registrationNumber === ''
        ? {}
        : { registrationNumber }),
      ...(lastName === undefined || lastName === '' ? {} : { lastName }),
      ...(firstName === undefined || firstName === '' ? {} : { firstName }),
      ...(lastNameAr === undefined ? {} : { lastNameAr }),
      ...(firstNameAr === undefined ? {} : { firstNameAr }),
      ...(sex === undefined ? {} : { sex }),
      ...(birthDate === undefined ? {} : { birthDate }),
      ...(birthPlace === undefined || birthPlace === '' ? {} : { birthPlace }),
      ...(institutionalEmail === undefined ? {} : { institutionalEmail }),
      ...(entryYear === undefined ? {} : { entryYear }),
      ...(enrollment === undefined ? {} : { enrollment }),
    },
    errors: reader.errors,
  };
}

export function parseStudentBody(body: unknown, mode: 'create' | 'update'): StudentWrite {
  const draft = readStudentDraft(body, mode);
  if (draft.errors.length > 0) {
    invalidFields(draft.errors);
  }
  return draft.input;
}
