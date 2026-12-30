import { HttpStatus } from '@nestjs/common';
import { PfeIrisErrorCode, pfeIrisError } from '../common/errors.js';
import type { FieldError } from '../subjects/subjects.types.js';

export const APPLICATION_STATUSES = ['pending', 'accepted', 'rejected', 'withdrawn'] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

/** Statuts comptabilisés dans le quota `PFE_IRIS_MAX_APPLICATIONS` et l'unicité partielle. */
export const APPLICATION_ACTIVE_STATUSES: readonly ApplicationStatus[] = ['pending', 'accepted'];

export const APPLICATION_DECISIONS = ['accepted', 'rejected'] as const;
export type ApplicationDecision = (typeof APPLICATION_DECISIONS)[number];

export interface ApplicationCreateInput {
  motivation: string;
}

export interface ApplicationDecisionInput {
  decision: ApplicationDecision;
  comment: string | null;
}

export interface ApplicationListQuery {
  page: number;
  pageSize: number;
  status?: ApplicationStatus;
  subjectId?: string;
  studentId?: string;
}

export interface ApplicationResponse {
  id: string;
  subjectId: string;
  studentId: string;
  motivation: string;
  status: ApplicationStatus;
  decidedBy: string | null;
  decidedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ApplicationListResponse {
  data: ApplicationResponse[];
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

export function parseApplicationCreate(body: unknown): ApplicationCreateInput {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throwValidation([
      { path: 'body', rule: 'TYPE', message: 'Le corps de la requête doit être un objet JSON.' },
    ]);
  }
  const raw = body as Record<string, unknown>;
  const errors: FieldError[] = [];
  const value = raw['motivation'];

  if (typeof value !== 'string' || value.trim().length === 0) {
    errors.push({
      path: 'motivation',
      rule: 'REQUIRED',
      message: 'Le message de motivation est obligatoire.',
    });
  } else {
    const trimmed = value.trim();
    if (trimmed.length < 10) {
      errors.push({
        path: 'motivation',
        rule: 'MIN_LENGTH',
        message: 'La motivation doit contenir au moins 10 caractères.',
      });
    } else if (trimmed.length > 1000) {
      errors.push({
        path: 'motivation',
        rule: 'MAX_LENGTH',
        message: 'La motivation ne peut pas dépasser 1000 caractères.',
      });
    }
    if (errors.length === 0) {
      return { motivation: trimmed };
    }
  }

  throwValidation(errors);
}

export function parseApplicationDecision(body: unknown): ApplicationDecisionInput {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throwValidation([
      { path: 'body', rule: 'TYPE', message: 'Le corps de la requête doit être un objet JSON.' },
    ]);
  }
  const raw = body as Record<string, unknown>;
  const errors: FieldError[] = [];
  const decision = raw['decision'];

  if (
    typeof decision !== 'string' ||
    !(APPLICATION_DECISIONS as readonly string[]).includes(decision)
  ) {
    errors.push({
      path: 'decision',
      rule: 'FORMAT',
      message: 'La décision doit être « accepted » ou « rejected ».',
    });
  }

  let comment: string | null = null;
  const rawComment = raw['comment'];
  if (rawComment !== undefined && rawComment !== null) {
    if (typeof rawComment !== 'string') {
      errors.push({
        path: 'comment',
        rule: 'TYPE',
        message: 'Le commentaire doit être une chaîne de caractères.',
      });
    } else {
      const trimmed = rawComment.trim();
      if (trimmed.length > 1000) {
        errors.push({
          path: 'comment',
          rule: 'MAX_LENGTH',
          message: 'Le commentaire ne peut pas dépasser 1000 caractères.',
        });
      } else if (trimmed.length > 0) {
        comment = trimmed;
      }
    }
  }

  if (errors.length > 0) throwValidation(errors);
  return { decision: decision as ApplicationDecision, comment };
}

export function parseApplicationListQuery(query: Record<string, unknown>): ApplicationListQuery {
  const errors: FieldError[] = [];
  const page = parsePositiveInt(query['page'], 'page', 1, 10_000, errors);
  const pageSize = parsePositiveInt(query['pageSize'], 'pageSize', 20, 100, errors);

  let status: ApplicationStatus | undefined;
  const rawStatus = query['status'];
  if (rawStatus !== undefined && rawStatus !== '') {
    if (
      typeof rawStatus !== 'string' ||
      !(APPLICATION_STATUSES as readonly string[]).includes(rawStatus)
    ) {
      errors.push({ path: 'status', rule: 'FORMAT', message: 'Le statut demandé est invalide.' });
    } else {
      status = rawStatus as ApplicationStatus;
    }
  }

  const subjectId =
    typeof query['subjectId'] === 'string' && query['subjectId'].trim().length > 0
      ? query['subjectId'].trim()
      : undefined;
  const studentId =
    typeof query['studentId'] === 'string' && query['studentId'].trim().length > 0
      ? query['studentId'].trim()
      : undefined;

  if (errors.length > 0) throwValidation(errors);
  return { page, pageSize, status, subjectId, studentId };
}

export function toApplicationResponse(row: {
  id: string;
  subjectId: string;
  studentId: string;
  motivation: string;
  status: string;
  decidedBy: string | null;
  decidedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): ApplicationResponse {
  return {
    id: row.id,
    subjectId: row.subjectId,
    studentId: row.studentId,
    motivation: row.motivation,
    status: row.status as ApplicationStatus,
    decidedBy: row.decidedBy,
    decidedAt: row.decidedAt ? row.decidedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
