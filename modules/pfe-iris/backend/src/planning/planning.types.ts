import { HttpStatus } from '@nestjs/common';
import { PfeIrisErrorCode, pfeIrisError } from '../common/errors.js';
import type { FieldError } from '../subjects/subjects.types.js';

export interface TimeSlotWriteInput {
  label: string;
  startsAt: Date;
  endsAt: Date;
  active: boolean;
}

export interface TimeSlotResponse {
  id: string;
  label: string;
  startsAt: string;
  endsAt: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TimeSlotListResponse {
  data: TimeSlotResponse[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export interface TeacherEligibilityInput {
  teacherId: string;
  eligible: boolean;
}

export interface TeacherEligibilityResponse {
  teacherId: string;
  eligible: boolean;
}

export interface TeacherUnavailabilityWriteInput {
  teacherId: string;
  startsAt: Date;
  endsAt: Date;
  reason: string | null;
}

export interface TeacherUnavailabilityResponse {
  id: string;
  teacherId: string;
  startsAt: string;
  endsAt: string;
  reason: string | null;
  createdAt: string;
  updatedAt: string;
}

function throwValidation(fields: FieldError[]): never {
  throw pfeIrisError(
    HttpStatus.UNPROCESSABLE_ENTITY,
    PfeIrisErrorCode.VALIDATION_FAILED,
    'La requête contient des champs invalides.',
    { fields },
  );
}

function parsePositiveInt(
  value: unknown,
  path: string,
  fallback: number,
  max: number,
  errors: FieldError[],
): number {
  if (value === undefined || value === '') return fallback;
  if (typeof value !== 'string' || !/^\d+$/.test(value)) {
    errors.push({
      path,
      rule: 'TYPE',
      message: `Le paramètre « ${path} » doit être un entier positif.`,
    });
    return fallback;
  }
  const parsed = Number.parseInt(value, 10);
  if (parsed < 1) {
    errors.push({
      path,
      rule: 'MINIMUM',
      message: `Le paramètre « ${path} » doit être supérieur ou égal à 1.`,
    });
    return fallback;
  }
  if (parsed > max) {
    errors.push({
      path,
      rule: 'MAXIMUM',
      message: `Le paramètre « ${path} » ne peut pas dépasser ${max}.`,
    });
    return fallback;
  }
  return parsed;
}

export function parseIsoDate(
  raw: unknown,
  path: string,
  label: string,
  errors: FieldError[],
): Date | null {
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    errors.push({ path, rule: 'REQUIRED', message: `Le champ « ${label} » est obligatoire.` });
    return null;
  }
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) {
    errors.push({
      path,
      rule: 'FORMAT',
      message: `Le champ « ${label} » doit être une date ISO 8601 valide.`,
    });
    return null;
  }
  return date;
}

export function parsePaginationQuery(query: Record<string, unknown>): {
  page: number;
  pageSize: number;
} {
  const errors: FieldError[] = [];
  const page = parsePositiveInt(query['page'], 'page', 1, 10_000, errors);
  const pageSize = parsePositiveInt(query['pageSize'], 'pageSize', 20, 100, errors);
  if (errors.length > 0) throwValidation(errors);
  return { page, pageSize };
}

export function parseTimeSlotWrite(body: unknown): TimeSlotWriteInput {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throwValidation([
      { path: 'body', rule: 'TYPE', message: 'Le corps de la requête doit être un objet JSON.' },
    ]);
  }
  const raw = body as Record<string, unknown>;
  const errors: FieldError[] = [];

  const rawLabel = raw['label'];
  let label = '';
  if (typeof rawLabel !== 'string' || rawLabel.trim().length === 0) {
    errors.push({
      path: 'label',
      rule: 'REQUIRED',
      message: 'Le libellé du créneau est obligatoire.',
    });
  } else {
    label = rawLabel.trim();
    if (label.length < 2) {
      errors.push({
        path: 'label',
        rule: 'MIN_LENGTH',
        message: 'Le libellé doit contenir au moins 2 caractères.',
      });
    } else if (label.length > 100) {
      errors.push({
        path: 'label',
        rule: 'MAX_LENGTH',
        message: 'Le libellé ne peut pas dépasser 100 caractères.',
      });
    }
  }

  const startsAt = parseIsoDate(raw['startsAt'], 'startsAt', 'début', errors);
  const endsAt = parseIsoDate(raw['endsAt'], 'endsAt', 'fin', errors);
  if (startsAt && endsAt && endsAt.getTime() <= startsAt.getTime()) {
    errors.push({
      path: 'endsAt',
      rule: 'RANGE',
      message: "L'heure de fin doit être strictement postérieure à l'heure de début.",
    });
  }

  let active = true;
  if (raw['active'] !== undefined) {
    if (typeof raw['active'] !== 'boolean') {
      errors.push({
        path: 'active',
        rule: 'TYPE',
        message: 'Le champ « active » doit être un booléen.',
      });
    } else {
      active = raw['active'];
    }
  }

  if (errors.length > 0 || !startsAt || !endsAt) throwValidation(errors);
  return { label, startsAt, endsAt, active };
}

export function parseTeacherEligibility(body: unknown): TeacherEligibilityInput {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throwValidation([
      { path: 'body', rule: 'TYPE', message: 'Le corps de la requête doit être un objet JSON.' },
    ]);
  }
  const raw = body as Record<string, unknown>;
  const errors: FieldError[] = [];

  const rawTeacherId = raw['teacherId'];
  const teacherId = typeof rawTeacherId === 'string' ? rawTeacherId.trim() : '';
  if (!teacherId) {
    errors.push({
      path: 'teacherId',
      rule: 'REQUIRED',
      message: "L'identifiant de l'enseignant est obligatoire.",
    });
  }

  const eligible = raw['eligible'];
  if (typeof eligible !== 'boolean') {
    errors.push({
      path: 'eligible',
      rule: 'TYPE',
      message: 'Le champ « eligible » doit être un booléen.',
    });
  }

  if (errors.length > 0) throwValidation(errors);
  return { teacherId, eligible: eligible as boolean };
}

export function parseEligibleFlag(body: unknown): boolean {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throwValidation([
      { path: 'body', rule: 'TYPE', message: 'Le corps de la requête doit être un objet JSON.' },
    ]);
  }
  const eligible = (body as Record<string, unknown>)['eligible'];
  if (typeof eligible !== 'boolean') {
    throwValidation([
      {
        path: 'eligible',
        rule: 'TYPE',
        message: 'Le champ « eligible » doit être un booléen.',
      },
    ]);
  }
  return eligible;
}

export function parseTeacherUnavailabilityWrite(body: unknown): TeacherUnavailabilityWriteInput {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throwValidation([
      { path: 'body', rule: 'TYPE', message: 'Le corps de la requête doit être un objet JSON.' },
    ]);
  }
  const raw = body as Record<string, unknown>;
  const errors: FieldError[] = [];

  const rawTeacherId = raw['teacherId'];
  const teacherId = typeof rawTeacherId === 'string' ? rawTeacherId.trim() : '';
  if (!teacherId) {
    errors.push({
      path: 'teacherId',
      rule: 'REQUIRED',
      message: "L'identifiant de l'enseignant est obligatoire.",
    });
  }

  const startsAt = parseIsoDate(raw['startsAt'], 'startsAt', 'début', errors);
  const endsAt = parseIsoDate(raw['endsAt'], 'endsAt', 'fin', errors);
  if (startsAt && endsAt && endsAt.getTime() <= startsAt.getTime()) {
    errors.push({
      path: 'endsAt',
      rule: 'RANGE',
      message: "L'heure de fin doit être strictement postérieure à l'heure de début.",
    });
  }

  let reason: string | null = null;
  const rawReason = raw['reason'];
  if (rawReason !== undefined && rawReason !== null) {
    if (typeof rawReason !== 'string') {
      errors.push({
        path: 'reason',
        rule: 'TYPE',
        message: 'Le motif doit être une chaîne de caractères.',
      });
    } else {
      const trimmed = rawReason.trim();
      if (trimmed.length > 500) {
        errors.push({
          path: 'reason',
          rule: 'MAX_LENGTH',
          message: 'Le motif ne peut pas dépasser 500 caractères.',
        });
      } else if (trimmed.length > 0) {
        reason = trimmed;
      }
    }
  }

  if (errors.length > 0 || !startsAt || !endsAt) throwValidation(errors);
  return { teacherId, startsAt, endsAt, reason };
}

export function toTimeSlotResponse(row: {
  id: string;
  label: string;
  startsAt: Date;
  endsAt: Date;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}): TimeSlotResponse {
  return {
    id: row.id,
    label: row.label,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    active: row.active,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toUnavailabilityResponse(row: {
  id: string;
  teacherId: string;
  startsAt: Date;
  endsAt: Date;
  reason: string | null;
  createdAt: Date;
  updatedAt: Date;
}): TeacherUnavailabilityResponse {
  return {
    id: row.id,
    teacherId: row.teacherId,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    reason: row.reason,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
