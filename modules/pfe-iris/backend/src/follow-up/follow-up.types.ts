import { HttpStatus } from '@nestjs/common';
import type { ApplicationResponse } from '../applications/applications.types.js';
import type { AssignmentResponse } from '../assignments/assignments.types.js';
import { PfeIrisErrorCode, pfeIrisError } from '../common/errors.js';
import type { FieldError } from '../subjects/subjects.types.js';

export type AnomalyCode =
  | 'ACCEPTED_APPLICATION_WHILE_ASSIGNED'
  | 'ASSIGNMENT_ON_CLOSED_SUBJECT'
  | 'CAPACITY_EXCEEDED'
  | 'INACTIVE_STUDENT';

export interface StudentAnomaly {
  code: AnomalyCode;
  message: string;
}

export interface UnassignedStudentsQuery {
  page: number;
  pageSize: number;
  academicYearId?: string;
  departmentId?: string;
  q?: string;
}

export interface UnassignedStudentItem {
  studentId: string;
  firstName: string;
  lastName: string;
  level: string;
  departmentId: string;
  pendingApplications: number;
  acceptedApplications: number;
}

export interface UnassignedStudentsResponse {
  data: UnassignedStudentItem[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export interface StudentSummaryResponse {
  studentId: string;
  applications: ApplicationResponse[];
  assignment: AssignmentResponse | null;
  anomalies: StudentAnomaly[];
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

export function parseUnassignedStudentsQuery(
  query: Record<string, unknown>,
): UnassignedStudentsQuery {
  const errors: FieldError[] = [];
  const page = parsePositiveInt(query['page'], 'page', 1, 10_000, errors);
  const pageSize = parsePositiveInt(query['pageSize'], 'pageSize', 20, 100, errors);

  const academicYearId =
    typeof query['academicYearId'] === 'string' && query['academicYearId'].trim().length > 0
      ? query['academicYearId'].trim()
      : undefined;
  const departmentId =
    typeof query['departmentId'] === 'string' && query['departmentId'].trim().length > 0
      ? query['departmentId'].trim()
      : undefined;

  let q: string | undefined;
  const rawQ = query['q'];
  if (rawQ !== undefined && rawQ !== '') {
    if (typeof rawQ !== 'string') {
      errors.push({
        path: 'q',
        rule: 'TYPE',
        message: 'Le paramètre « q » doit être une chaîne de caractères.',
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

  if (errors.length > 0) throwValidation(errors);
  return { page, pageSize, academicYearId, departmentId, q };
}
