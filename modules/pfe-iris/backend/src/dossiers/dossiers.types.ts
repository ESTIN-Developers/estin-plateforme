import { HttpStatus } from '@nestjs/common';
import { PfeIrisErrorCode, pfeIrisError } from '../common/errors.js';
import type { FieldError } from '../subjects/subjects.types.js';

export const DOCUMENT_TYPES = ['authorization', 'thesis', 'plagiarism_report'] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

export interface DossierListQuery {
  page: number;
  pageSize: number;
  complete?: boolean;
  academicYearId?: string;
}

export interface DocumentVersionResponse {
  id: string;
  documentId: string;
  type: DocumentType;
  version: number;
  fileName: string;
  sizeBytes: number;
  sha256: string;
  uploadedBy: string;
  createdAt: string;
}

export interface DossierDocumentSlot {
  type: DocumentType;
  present: boolean;
  latestVersion: DocumentVersionResponse | null;
}

export interface DossierResponse {
  assignmentId: string;
  studentId: string;
  subjectId: string;
  supervisorId: string;
  complete: boolean;
  documents: DossierDocumentSlot[];
  defenseId: string | null;
}

export interface DossierListResponse {
  data: DossierResponse[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export interface DossierHistoryResponse {
  data: DocumentVersionResponse[];
}

export interface UploadedMultipartFile {
  originalname: string;
  buffer: Buffer;
  size: number;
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

export function isDocumentType(value: string): value is DocumentType {
  return (DOCUMENT_TYPES as readonly string[]).includes(value);
}

export function parseDocumentType(raw: unknown): DocumentType {
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    throwValidation([
      {
        path: 'type',
        rule: 'REQUIRED',
        message: 'Le type de document est obligatoire.',
      },
    ]);
  }
  const trimmed = raw.trim();
  if (!isDocumentType(trimmed)) {
    throwValidation([
      {
        path: 'type',
        rule: 'FORMAT',
        message:
          'Le type de document doit être « authorization », « thesis » ou « plagiarism_report ».',
      },
    ]);
  }
  return trimmed;
}

export function parseDossierListQuery(query: Record<string, unknown>): DossierListQuery {
  const errors: FieldError[] = [];
  const page = parsePositiveInt(query['page'], 'page', 1, 10_000, errors);
  const pageSize = parsePositiveInt(query['pageSize'], 'pageSize', 20, 100, errors);

  let complete: boolean | undefined;
  const rawComplete = query['complete'];
  if (rawComplete !== undefined && rawComplete !== '') {
    if (rawComplete === 'true') {
      complete = true;
    } else if (rawComplete === 'false') {
      complete = false;
    } else {
      errors.push({
        path: 'complete',
        rule: 'FORMAT',
        message: 'Le paramètre « complete » doit valoir « true » ou « false ».',
      });
    }
  }

  const academicYearId =
    typeof query['academicYearId'] === 'string' && query['academicYearId'].trim().length > 0
      ? query['academicYearId'].trim()
      : undefined;

  if (errors.length > 0) throwValidation(errors);
  return { page, pageSize, complete, academicYearId };
}

export function toDocumentVersionResponse(
  type: DocumentType,
  row: {
    id: string;
    documentId: string;
    version: number;
    fileName: string;
    sizeBytes: number;
    sha256: string;
    uploadedBy: string;
    createdAt: Date;
  },
): DocumentVersionResponse {
  return {
    id: row.id,
    documentId: row.documentId,
    type,
    version: row.version,
    fileName: row.fileName,
    sizeBytes: row.sizeBytes,
    sha256: row.sha256,
    uploadedBy: row.uploadedBy,
    createdAt: row.createdAt.toISOString(),
  };
}
