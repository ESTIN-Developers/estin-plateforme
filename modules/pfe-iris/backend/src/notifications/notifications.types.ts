import { HttpStatus } from '@nestjs/common';
import { PfeIrisErrorCode, pfeIrisError } from '../common/errors.js';
import type { FieldError } from '../subjects/subjects.types.js';

export interface NotificationListQuery {
  page: number;
  pageSize: number;
  unreadOnly: boolean;
}

export interface NotificationResponse {
  id: string;
  type: string;
  message: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationListResponse {
  data: NotificationResponse[];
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

export function parseNotificationListQuery(query: Record<string, unknown>): NotificationListQuery {
  const errors: FieldError[] = [];
  const page = parsePositiveInt(query['page'], 'page', 1, 10_000, errors);
  const pageSize = parsePositiveInt(query['pageSize'], 'pageSize', 20, 100, errors);

  let unreadOnly = false;
  const rawUnread = query['unreadOnly'];
  if (rawUnread !== undefined && rawUnread !== '') {
    if (rawUnread === 'true' || rawUnread === true) {
      unreadOnly = true;
    } else if (rawUnread === 'false' || rawUnread === false) {
      unreadOnly = false;
    } else {
      errors.push({
        path: 'unreadOnly',
        rule: 'FORMAT',
        message: 'Le paramètre « unreadOnly » doit être « true » ou « false ».',
      });
    }
  }

  if (errors.length > 0) throwValidation(errors);
  return { page, pageSize, unreadOnly };
}

export function toNotificationResponse(row: {
  id: string;
  type: string;
  message: string;
  link: string | null;
  readAt: Date | null;
  createdAt: Date;
}): NotificationResponse {
  return {
    id: row.id,
    type: row.type,
    message: row.message,
    link: row.link,
    readAt: row.readAt ? row.readAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}
