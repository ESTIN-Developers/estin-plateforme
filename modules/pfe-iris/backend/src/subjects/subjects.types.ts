import { HttpStatus } from '@nestjs/common';
import { PfeIrisErrorCode, pfeIrisError } from '../common/errors.js';

export const SUBJECT_STATUSES = [
  'draft',
  'submitted',
  'in_review',
  'validated',
  'to_revise',
  'rejected',
  'closed',
] as const;

export type SubjectStatus = (typeof SUBJECT_STATUSES)[number];

/** Statuts comptabilisés dans le quota annuel par enseignant (`PFE_IRIS_MAX_SUBJECTS`). */
export const SUBJECT_QUOTA_STATUSES: readonly SubjectStatus[] = [
  'submitted',
  'in_review',
  'to_revise',
  'validated',
];

/** Statuts autorisant la modification et la soumission par l'enseignant propriétaire. */
export const SUBJECT_EDITABLE_STATUSES: readonly SubjectStatus[] = ['draft', 'to_revise'];

export const SUBJECT_DECISIONS = ['validated', 'to_revise', 'rejected'] as const;
export type SubjectDecision = (typeof SUBJECT_DECISIONS)[number];

/** Statuts depuis lesquels l'administration peut prendre une décision. */
export const SUBJECT_DECIDABLE_STATUSES: readonly SubjectStatus[] = ['submitted', 'in_review'];

export interface SubjectDecisionInput {
  decision: SubjectDecision;
  comment: string | null;
}

export interface SubjectClosureInput {
  comment: string | null;
}

export interface SubjectEventResponse {
  id: string;
  subjectId: string;
  fromStatus: string | null;
  toStatus: string;
  actorId: string;
  comment: string | null;
  createdAt: string;
}

export interface SubjectHistoryResponse {
  data: SubjectEventResponse[];
}

export interface FieldError {
  path: string;
  rule: string;
  message: string;
}

export interface SubjectWriteInput {
  title: string;
  description: string;
  problem: string;
  objectives: string;
  expectedResults: string;
  technologies: string[];
  domain: string;
  prerequisites: string | null;
  constraints: string | null;
  capacity: number | null;
}

export interface SubjectListQuery {
  page: number;
  pageSize: number;
  status?: SubjectStatus;
  academicYearId?: string;
  supervisorId?: string;
  domain?: string;
  q?: string;
}

export interface SubjectResponse {
  id: string;
  title: string;
  description: string;
  problem: string;
  objectives: string;
  expectedResults: string;
  technologies: string[];
  domain: string;
  prerequisites: string | null;
  constraints: string | null;
  capacity: number | null;
  status: SubjectStatus;
  supervisorId: string;
  academicYearId: string;
  activeAssignmentsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface SubjectListResponse {
  data: SubjectResponse[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export interface SubjectWithCount {
  id: string;
  title: string;
  description: string;
  problem: string;
  objectives: string;
  expectedResults: string;
  technologies: string[];
  domain: string;
  prerequisites: string | null;
  constraints: string | null;
  capacity: number | null;
  status: string;
  supervisorId: string;
  academicYearId: string;
  createdAt: Date;
  updatedAt: Date;
  _count: { assignments: number };
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

export function isSubjectStatus(value: string): value is SubjectStatus {
  return (SUBJECT_STATUSES as readonly string[]).includes(value);
}

function throwValidation(fields: FieldError[]): never {
  throw pfeIrisError(
    HttpStatus.UNPROCESSABLE_ENTITY,
    PfeIrisErrorCode.VALIDATION_FAILED,
    'La requête contient des champs invalides.',
    { fields },
  );
}

function checkRequiredString(
  raw: Record<string, unknown>,
  path: string,
  label: string,
  min: number,
  max: number,
  errors: FieldError[],
): string {
  const value = raw[path];
  if (typeof value !== 'string') {
    errors.push({ path, rule: 'REQUIRED', message: `Le champ « ${label} » est obligatoire.` });
    return '';
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    errors.push({ path, rule: 'REQUIRED', message: `Le champ « ${label} » est obligatoire.` });
    return '';
  }
  if (trimmed.length < min) {
    errors.push({
      path,
      rule: 'MIN_LENGTH',
      message: `Le champ « ${label} » doit contenir au moins ${min} caractères.`,
    });
  } else if (trimmed.length > max) {
    errors.push({
      path,
      rule: 'MAX_LENGTH',
      message: `Le champ « ${label} » ne peut pas dépasser ${max} caractères.`,
    });
  }
  return trimmed;
}

function checkOptionalString(
  raw: Record<string, unknown>,
  path: string,
  label: string,
  max: number,
  errors: FieldError[],
): string | null {
  const value = raw[path];
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') {
    errors.push({
      path,
      rule: 'TYPE',
      message: `Le champ « ${label} » doit être une chaîne de caractères.`,
    });
    return null;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  if (trimmed.length > max) {
    errors.push({
      path,
      rule: 'MAX_LENGTH',
      message: `Le champ « ${label} » ne peut pas dépasser ${max} caractères.`,
    });
  }
  return trimmed;
}

function checkTechnologies(raw: Record<string, unknown>, errors: FieldError[]): string[] {
  const value = raw['technologies'];
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    errors.push({
      path: 'technologies',
      rule: 'TYPE',
      message: 'Le champ « technologies » doit être une liste de chaînes de caractères.',
    });
    return [];
  }
  const result: string[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < value.length; i++) {
    const item = value[i];
    if (typeof item !== 'string') {
      errors.push({
        path: `technologies[${i}]`,
        rule: 'TYPE',
        message: 'Chaque technologie doit être une chaîne de caractères.',
      });
      continue;
    }
    const trimmed = item.trim();
    if (trimmed.length === 0) continue;
    if (trimmed.length > 60) {
      errors.push({
        path: `technologies[${i}]`,
        rule: 'MAX_LENGTH',
        message: 'Une technologie ne peut pas dépasser 60 caractères.',
      });
      continue;
    }
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(trimmed);
    }
  }
  return result;
}

function checkCapacity(raw: Record<string, unknown>, errors: FieldError[]): number | null {
  const value = raw['capacity'];
  if (value === undefined || value === null) return null;
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    errors.push({
      path: 'capacity',
      rule: 'TYPE',
      message: 'La capacité doit être un nombre entier compris entre 1 et 3.',
    });
    return null;
  }
  if (value < 1) {
    errors.push({
      path: 'capacity',
      rule: 'MINIMUM',
      message: 'La capacité doit être au moins égale à 1.',
    });
  } else if (value > 3) {
    errors.push({
      path: 'capacity',
      rule: 'MAXIMUM',
      message: 'La capacité ne peut pas dépasser 3.',
    });
  }
  return value;
}

export function parseSubjectWrite(body: unknown): SubjectWriteInput {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throwValidation([
      { path: 'body', rule: 'TYPE', message: 'Le corps de la requête doit être un objet JSON.' },
    ]);
  }
  const raw = body as Record<string, unknown>;
  const errors: FieldError[] = [];

  const title = checkRequiredString(raw, 'title', 'titre', 5, 200, errors);
  const description = checkRequiredString(raw, 'description', 'description', 10, 4000, errors);
  const problem = checkRequiredString(raw, 'problem', 'problématique', 10, 2000, errors);
  const objectives = checkRequiredString(raw, 'objectives', 'objectifs', 10, 2000, errors);
  const expectedResults = checkRequiredString(
    raw,
    'expectedResults',
    'résultats attendus',
    10,
    2000,
    errors,
  );
  const domain = checkRequiredString(raw, 'domain', 'domaine', 2, 100, errors);
  const technologies = checkTechnologies(raw, errors);
  const prerequisites = checkOptionalString(raw, 'prerequisites', 'prérequis', 1000, errors);
  const constraints = checkOptionalString(raw, 'constraints', 'contraintes', 1000, errors);
  const capacity = checkCapacity(raw, errors);

  if (errors.length > 0) throwValidation(errors);

  return {
    title,
    description,
    problem,
    objectives,
    expectedResults,
    technologies,
    domain,
    prerequisites,
    constraints,
    capacity,
  };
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

export function parseSubjectListQuery(query: Record<string, unknown>): SubjectListQuery {
  const errors: FieldError[] = [];
  const page = parsePositiveInt(query['page'], 'page', 1, 10_000, errors);
  const pageSize = parsePositiveInt(query['pageSize'], 'pageSize', 20, 100, errors);

  let status: SubjectStatus | undefined;
  const rawStatus = query['status'];
  if (rawStatus !== undefined && rawStatus !== '') {
    if (typeof rawStatus !== 'string' || !isSubjectStatus(rawStatus)) {
      errors.push({
        path: 'status',
        rule: 'FORMAT',
        message: 'Le statut demandé est invalide.',
      });
    } else {
      status = rawStatus;
    }
  }

  let q: string | undefined;
  const rawQ = query['q'];
  if (rawQ !== undefined && rawQ !== '') {
    if (typeof rawQ !== 'string') {
      errors.push({
        path: 'q',
        rule: 'TYPE',
        message: 'La recherche doit être une chaîne de caractères.',
      });
    } else {
      const trimmed = rawQ.trim();
      if (trimmed.length > 120) {
        errors.push({
          path: 'q',
          rule: 'MAX_LENGTH',
          message: 'La recherche ne peut pas dépasser 120 caractères.',
        });
      } else if (trimmed.length > 0) {
        q = trimmed;
      }
    }
  }

  const academicYearId =
    typeof query['academicYearId'] === 'string' && query['academicYearId'].trim().length > 0
      ? query['academicYearId'].trim()
      : undefined;
  const supervisorId =
    typeof query['supervisorId'] === 'string' && query['supervisorId'].trim().length > 0
      ? query['supervisorId'].trim()
      : undefined;
  const domain =
    typeof query['domain'] === 'string' && query['domain'].trim().length > 0
      ? query['domain'].trim()
      : undefined;

  if (errors.length > 0) throwValidation(errors);

  return { page, pageSize, status, academicYearId, supervisorId, domain, q };
}

export function parseSubjectDecision(body: unknown): SubjectDecisionInput {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throwValidation([
      { path: 'body', rule: 'TYPE', message: 'Le corps de la requête doit être un objet JSON.' },
    ]);
  }
  const raw = body as Record<string, unknown>;
  const errors: FieldError[] = [];

  const decision = raw['decision'];
  const validDecision =
    typeof decision === 'string' && (SUBJECT_DECISIONS as readonly string[]).includes(decision);
  if (!validDecision) {
    errors.push({
      path: 'decision',
      rule: 'FORMAT',
      message: 'La décision doit être « validated », « to_revise » ou « rejected ».',
    });
  }

  const comment = checkOptionalString(raw, 'comment', 'commentaire', 1000, errors);
  if (validDecision && (decision === 'to_revise' || decision === 'rejected') && !comment) {
    errors.push({
      path: 'comment',
      rule: 'REQUIRED',
      message:
        decision === 'rejected'
          ? 'Un motif est obligatoire pour refuser un sujet.'
          : 'Des observations sont obligatoires pour demander des modifications.',
    });
  }

  if (errors.length > 0) throwValidation(errors);

  return { decision: decision as SubjectDecision, comment };
}

export function parseSubjectClosure(body: unknown): SubjectClosureInput {
  if (body === undefined || body === null) return { comment: null };
  if (typeof body !== 'object' || Array.isArray(body)) {
    throwValidation([
      { path: 'body', rule: 'TYPE', message: 'Le corps de la requête doit être un objet JSON.' },
    ]);
  }
  const raw = body as Record<string, unknown>;
  const errors: FieldError[] = [];
  const comment = checkOptionalString(raw, 'comment', 'commentaire', 1000, errors);
  if (errors.length > 0) throwValidation(errors);
  return { comment };
}

export function toSubjectEventResponse(row: {
  id: string;
  subjectId: string;
  fromStatus: string | null;
  toStatus: string;
  actorId: string;
  comment: string | null;
  createdAt: Date;
}): SubjectEventResponse {
  return {
    id: row.id,
    subjectId: row.subjectId,
    fromStatus: row.fromStatus,
    toStatus: row.toStatus,
    actorId: row.actorId,
    comment: row.comment,
    createdAt: row.createdAt.toISOString(),
  };
}

export function toSubjectResponse(row: SubjectWithCount): SubjectResponse {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    problem: row.problem,
    objectives: row.objectives,
    expectedResults: row.expectedResults,
    technologies: row.technologies,
    domain: row.domain,
    prerequisites: row.prerequisites,
    constraints: row.constraints,
    capacity: row.capacity,
    status: row.status as SubjectStatus,
    supervisorId: row.supervisorId,
    academicYearId: row.academicYearId,
    activeAssignmentsCount: row._count.assignments,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
