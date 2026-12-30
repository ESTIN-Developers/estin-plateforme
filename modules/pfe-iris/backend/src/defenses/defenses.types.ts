import { HttpStatus } from '@nestjs/common';
import { PfeIrisErrorCode, pfeIrisError } from '../common/errors.js';
import type { DocumentType } from '../dossiers/dossiers.types.js';
import { parseIsoDate } from '../planning/planning.types.js';
import { isUuid, type FieldError } from '../subjects/subjects.types.js';

export const DEFENSE_STATUSES = ['scheduled', 'held', 'report_submitted', 'cancelled'] as const;
export type DefenseStatus = (typeof DEFENSE_STATUSES)[number];

export type DefenseConflictKind =
  'room' | 'jury' | 'student' | 'supervisor' | 'eligibility' | 'unavailability';

export interface DefenseConflict {
  kind: DefenseConflictKind;
  targetId: string;
  message: string;
}

export interface DefenseCheckResponse {
  ok: boolean;
  missingDocuments: DocumentType[];
  conflicts: DefenseConflict[];
}

export interface JuryMemberInput {
  teacherId: string;
  isPresident: boolean;
}

export interface DefenseWriteInput {
  assignmentId: string;
  roomId: string;
  startsAt: Date;
  endsAt: Date;
  jury: JuryMemberInput[];
}

export interface DefenseListQuery {
  page: number;
  pageSize: number;
  status?: DefenseStatus;
}

export interface DefenseCancelInput {
  reason: string;
}

export interface DefenseResponse {
  id: string;
  assignmentId: string;
  roomId: string;
  startsAt: string;
  endsAt: string;
  status: DefenseStatus;
  jury: JuryMemberInput[];
  cancelledReason: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DefenseReportVersionResponse {
  id: string;
  defenseId: string;
  version: number;
  fileName: string;
  sizeBytes: number;
  sha256: string;
  uploadedBy: string;
  createdAt: string;
}

export interface DefenseReportListResponse {
  data: DefenseReportVersionResponse[];
}

export function toDefenseReportVersionResponse(row: {
  id: string;
  defenseId: string;
  version: number;
  fileName: string;
  sizeBytes: number;
  sha256: string;
  uploadedBy: string;
  createdAt: Date;
}): DefenseReportVersionResponse {
  return {
    id: row.id,
    defenseId: row.defenseId,
    version: row.version,
    fileName: row.fileName,
    sizeBytes: row.sizeBytes,
    sha256: row.sha256,
    uploadedBy: row.uploadedBy,
    createdAt: row.createdAt.toISOString(),
  };
}

export interface DefenseListResponse {
  data: DefenseResponse[];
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

export function parseDefenseListQuery(query: Record<string, unknown>): DefenseListQuery {
  const errors: FieldError[] = [];
  const page = parsePositiveInt(query['page'], 'page', 1, 10_000, errors);
  const pageSize = parsePositiveInt(query['pageSize'], 'pageSize', 20, 100, errors);

  let status: DefenseStatus | undefined;
  const rawStatus = query['status'];
  if (rawStatus !== undefined && rawStatus !== '') {
    if (
      typeof rawStatus !== 'string' ||
      !(DEFENSE_STATUSES as readonly string[]).includes(rawStatus)
    ) {
      errors.push({ path: 'status', rule: 'FORMAT', message: 'Le statut demandé est invalide.' });
    } else {
      status = rawStatus as DefenseStatus;
    }
  }

  if (errors.length > 0) throwValidation(errors);
  return { page, pageSize, status };
}

export function parseDefenseWrite(body: unknown): DefenseWriteInput {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throwValidation([
      { path: 'body', rule: 'TYPE', message: 'Le corps de la requête doit être un objet JSON.' },
    ]);
  }
  const raw = body as Record<string, unknown>;
  const errors: FieldError[] = [];

  const rawAssignmentId = raw['assignmentId'];
  const assignmentId = typeof rawAssignmentId === 'string' ? rawAssignmentId.trim() : '';
  if (!assignmentId) {
    errors.push({
      path: 'assignmentId',
      rule: 'REQUIRED',
      message: "L'identifiant de l'affectation est obligatoire.",
    });
  } else if (!isUuid(assignmentId)) {
    errors.push({
      path: 'assignmentId',
      rule: 'FORMAT',
      message: "L'identifiant de l'affectation doit être un UUID valide.",
    });
  }

  const rawRoomId = raw['roomId'];
  const roomId = typeof rawRoomId === 'string' ? rawRoomId.trim() : '';
  if (!roomId) {
    errors.push({
      path: 'roomId',
      rule: 'REQUIRED',
      message: 'La salle est obligatoire.',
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

  const jury: JuryMemberInput[] = [];
  const rawJury = raw['jury'];
  if (!Array.isArray(rawJury)) {
    errors.push({
      path: 'jury',
      rule: 'REQUIRED',
      message: 'La composition du jury (3 enseignants) est obligatoire.',
    });
  } else {
    if (rawJury.length !== 3) {
      errors.push({
        path: 'jury',
        rule: 'LENGTH',
        message: 'Le jury doit comporter exactement 3 enseignants distincts.',
      });
    }
    const seen = new Set<string>();
    let presidentCount = 0;

    rawJury.forEach((entry, index) => {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        errors.push({
          path: `jury[${index}]`,
          rule: 'TYPE',
          message: 'Chaque membre du jury doit être un objet.',
        });
        return;
      }
      const item = entry as Record<string, unknown>;
      const teacherId = typeof item['teacherId'] === 'string' ? item['teacherId'].trim() : '';
      const isPresident = item['isPresident'];
      if (!teacherId) {
        errors.push({
          path: `jury[${index}].teacherId`,
          rule: 'REQUIRED',
          message: "L'identifiant de l'enseignant du jury est obligatoire.",
        });
      } else if (seen.has(teacherId)) {
        errors.push({
          path: `jury[${index}].teacherId`,
          rule: 'DUPLICATE',
          message: `L'enseignant ${teacherId} apparaît plusieurs fois dans le jury.`,
        });
      } else {
        seen.add(teacherId);
      }

      if (typeof isPresident !== 'boolean') {
        errors.push({
          path: `jury[${index}].isPresident`,
          rule: 'TYPE',
          message: 'Le rôle de président doit être un booléen.',
        });
      } else if (isPresident) {
        presidentCount += 1;
      }

      if (teacherId && typeof isPresident === 'boolean') {
        jury.push({ teacherId, isPresident });
      }
    });

    if (rawJury.length === 3 && presidentCount !== 1) {
      errors.push({
        path: 'jury',
        rule: 'PRESIDENT',
        message: 'Le jury doit comporter exactement un président.',
      });
    }
  }

  if (errors.length > 0 || !startsAt || !endsAt) throwValidation(errors);
  return { assignmentId, roomId, startsAt, endsAt, jury };
}

export function parseDefenseCancel(body: unknown): DefenseCancelInput {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throwValidation([
      { path: 'body', rule: 'TYPE', message: 'Le corps de la requête doit être un objet JSON.' },
    ]);
  }
  const value = (body as Record<string, unknown>)['reason'];
  if (typeof value !== 'string' || value.trim().length === 0) {
    throwValidation([
      { path: 'reason', rule: 'REQUIRED', message: "Le motif d'annulation est obligatoire." },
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

export function toDefenseResponse(row: {
  id: string;
  assignmentId: string;
  roomId: string;
  startsAt: Date;
  endsAt: Date;
  status: string;
  jury: Array<{ teacherId: string; isPresident: boolean }>;
  cancelledReason: string | null;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): DefenseResponse {
  return {
    id: row.id,
    assignmentId: row.assignmentId,
    roomId: row.roomId,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    status: row.status as DefenseStatus,
    jury: [...row.jury]
      .sort(
        (a, b) =>
          Number(b.isPresident) - Number(a.isPresident) || a.teacherId.localeCompare(b.teacherId),
      )
      .map((m) => ({ teacherId: m.teacherId, isPresident: m.isPresident })),
    cancelledReason: row.cancelledReason,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
