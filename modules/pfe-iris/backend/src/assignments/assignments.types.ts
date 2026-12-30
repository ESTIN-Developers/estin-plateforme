import { HttpStatus } from '@nestjs/common';
import { PfeIrisErrorCode, pfeIrisError } from '../common/errors.js';
import type { FieldError } from '../subjects/subjects.types.js';
import { isUuid } from '../subjects/subjects.types.js';

export const ASSIGNMENT_STATUSES = ['active', 'cancelled'] as const;
export type AssignmentStatus = (typeof ASSIGNMENT_STATUSES)[number];

export interface AssignmentCreateInput {
  applicationId: string;
}

export interface AssignmentCancelInput {
  reason: string;
}

export interface AssignmentListQuery {
  page: number;
  pageSize: number;
  status?: AssignmentStatus;
  academicYearId?: string;
  subjectId?: string;
}

export interface AssignmentResponse {
  id: string;
  subjectId: string;
  studentId: string;
  supervisorId: string;
  academicYearId: string;
  status: AssignmentStatus;
  cancelledReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AssignmentListResponse {
  data: AssignmentResponse[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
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

export function parseAssignmentCreate(body: unknown): AssignmentCreateInput {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throwValidation([
      { path: 'body', rule: 'TYPE', message: 'Le corps de la requête doit être un objet JSON.' },
    ]);
  }
  const raw = body as Record<string, unknown>;
  const applicationId = raw['applicationId'];

  if (typeof applicationId !== 'string' || applicationId.trim().length === 0) {
    throwValidation([
      {
        path: 'applicationId',
        rule: 'REQUIRED',
        message: "L'identifiant de la candidature est obligatoire.",
      },
    ]);
  }

  const trimmed = applicationId.trim();
  if (!isUuid(trimmed)) {
    throwValidation([
      {
        path: 'applicationId',
        rule: 'FORMAT',
        message: "L'identifiant de la candidature doit être un UUID valide.",
      },
    ]);
  }

  return { applicationId: trimmed };
}

export function parseAssignmentCancel(body: unknown): AssignmentCancelInput {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throwValidation([
      { path: 'body', rule: 'TYPE', message: 'Le corps de la requête doit être un objet JSON.' },
    ]);
  }
  const raw = body as Record<string, unknown>;
  const value = raw['reason'];

  if (typeof value !== 'string' || value.trim().length === 0) {
    throwValidation([
      {
        path: 'reason',
        rule: 'REQUIRED',
        message: "Le motif d'annulation est obligatoire.",
      },
    ]);
  }

  const trimmed = value.trim();
  if (trimmed.length < 5) {
    throwValidation([
      {
        path: 'reason',
        rule: 'MIN_LENGTH',
        message: "Le motif d'annulation doit contenir au moins 5 caractères.",
      },
    ]);
  }
  if (trimmed.length > 1000) {
    throwValidation([
      {
        path: 'reason',
        rule: 'MAX_LENGTH',
        message: "Le motif d'annulation ne peut pas dépasser 1000 caractères.",
      },
    ]);
  }

  return { reason: trimmed };
}

export function parseAssignmentListQuery(query: Record<string, unknown>): AssignmentListQuery {
  const errors: FieldError[] = [];
  const page = parsePositiveInt(query['page'], 'page', 1, 10_000, errors);
  const pageSize = parsePositiveInt(query['pageSize'], 'pageSize', 20, 100, errors);

  let status: AssignmentStatus | undefined;
  const rawStatus = query['status'];
  if (rawStatus !== undefined && rawStatus !== '') {
    if (
      typeof rawStatus !== 'string' ||
      !(ASSIGNMENT_STATUSES as readonly string[]).includes(rawStatus)
    ) {
      errors.push({ path: 'status', rule: 'FORMAT', message: 'Le statut demandé est invalide.' });
    } else {
      status = rawStatus as AssignmentStatus;
    }
  }

  const academicYearId =
    typeof query['academicYearId'] === 'string' && query['academicYearId'].trim().length > 0
      ? query['academicYearId'].trim()
      : undefined;
  const subjectId =
    typeof query['subjectId'] === 'string' && query['subjectId'].trim().length > 0
      ? query['subjectId'].trim()
      : undefined;

  if (errors.length > 0) throwValidation(errors);
  return { page, pageSize, status, academicYearId, subjectId };
}

export function toAssignmentResponse(row: {
  id: string;
  subjectId: string;
  studentId: string;
  supervisorId: string;
  academicYearId: string;
  status: string;
  cancelledReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}): AssignmentResponse {
  return {
    id: row.id,
    subjectId: row.subjectId,
    studentId: row.studentId,
    supervisorId: row.supervisorId,
    academicYearId: row.academicYearId,
    status: row.status as AssignmentStatus,
    cancelledReason: row.cancelledReason,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
