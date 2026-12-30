import { HttpStatus } from '@nestjs/common';
import { ASSIGNMENT_STATUSES } from '../assignments/assignments.types.js';
import { PfeIrisErrorCode, pfeIrisError } from '../common/errors.js';
import { DEFENSE_STATUSES } from '../defenses/defenses.types.js';
import { SUBJECT_STATUSES, type FieldError } from '../subjects/subjects.types.js';

export const EXPORT_REPORT_TYPES = ['assignments', 'subjects', 'dossiers', 'defenses'] as const;
export type ExportReportType = (typeof EXPORT_REPORT_TYPES)[number];

export const EXPORT_FORMATS = ['xlsx', 'pdf'] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export interface ExportQuery {
  format: ExportFormat;
  academicYearId?: string;
  status?: string;
  departmentId?: string;
  complete?: boolean;
  q?: string;
}

export interface ExportFile {
  buffer: Buffer;
  contentType: string;
  fileName: string;
}

export const XLSX_CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const PDF_CONTENT_TYPE = 'application/pdf';

const STATUS_BY_REPORT: Partial<Record<ExportReportType, readonly string[]>> = {
  assignments: ASSIGNMENT_STATUSES,
  subjects: SUBJECT_STATUSES,
  defenses: DEFENSE_STATUSES,
};

function throwValidation(fields: FieldError[]): never {
  throw pfeIrisError(
    HttpStatus.UNPROCESSABLE_ENTITY,
    PfeIrisErrorCode.VALIDATION_FAILED,
    'La requête contient des champs invalides.',
    { fields },
  );
}

export function parseExportReportType(raw: string): ExportReportType {
  if (!(EXPORT_REPORT_TYPES as readonly string[]).includes(raw)) {
    throwValidation([
      {
        path: 'reportType',
        rule: 'ENUM',
        message: 'Le type de rapport doit être assignments, subjects, dossiers ou defenses.',
      },
    ]);
  }
  return raw as ExportReportType;
}

export function parseExportQuery(
  reportType: ExportReportType,
  query: Record<string, unknown>,
): ExportQuery {
  const errors: FieldError[] = [];

  const rawFormat = query['format'];
  let format: ExportFormat = 'xlsx';
  if (typeof rawFormat !== 'string' || !(EXPORT_FORMATS as readonly string[]).includes(rawFormat)) {
    errors.push({
      path: 'format',
      rule: 'ENUM',
      message: 'Le paramètre « format » est obligatoire (« xlsx » ou « pdf »).',
    });
  } else {
    format = rawFormat as ExportFormat;
  }

  const academicYearId =
    typeof query['academicYearId'] === 'string' && query['academicYearId'].trim().length > 0
      ? query['academicYearId'].trim()
      : undefined;

  const departmentId =
    typeof query['departmentId'] === 'string' && query['departmentId'].trim().length > 0
      ? query['departmentId'].trim()
      : undefined;

  let status: string | undefined;
  const rawStatus = query['status'];
  if (typeof rawStatus === 'string' && rawStatus.trim().length > 0) {
    const trimmed = rawStatus.trim();
    const allowed = STATUS_BY_REPORT[reportType];
    if (allowed && !allowed.includes(trimmed)) {
      errors.push({
        path: 'status',
        rule: 'ENUM',
        message: `Le statut « ${trimmed} » n’est pas valide pour le rapport « ${reportType} ».`,
      });
    } else {
      status = trimmed;
    }
  }

  let complete: boolean | undefined;
  const rawComplete = query['complete'];
  if (rawComplete !== undefined && rawComplete !== '') {
    if (rawComplete === 'true' || rawComplete === true) {
      complete = true;
    } else if (rawComplete === 'false' || rawComplete === false) {
      complete = false;
    } else {
      errors.push({
        path: 'complete',
        rule: 'TYPE',
        message: 'Le paramètre « complete » doit être « true » ou « false ».',
      });
    }
  }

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
  return { format, academicYearId, status, departmentId, complete, q };
}
