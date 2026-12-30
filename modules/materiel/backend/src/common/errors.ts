import { ErrorCode, moduleErrorCode } from '@estin/shell-errors';
import { ApiException } from '@estin/shell-nest';

/** Codes propres au module, préfixés `MATERIEL_` (format commun de P3). */
export const MATERIEL_ERRORS = {
  NOT_A_MEMBER: moduleErrorCode('materiel', 'NOT_A_MEMBER'),
  MEMBERSHIP_INACTIVE: moduleErrorCode('materiel', 'MEMBERSHIP_INACTIVE'),
  ROLE_FORBIDDEN: moduleErrorCode('materiel', 'ROLE_FORBIDDEN'),
  LAST_ADMIN: moduleErrorCode('materiel', 'LAST_ADMIN'),
  INSUFFICIENT_STOCK: moduleErrorCode('materiel', 'INSUFFICIENT_STOCK'),
  RETURN_EXCEEDS_LOAN: moduleErrorCode('materiel', 'RETURN_EXCEEDS_LOAN'),
  INVALID_TRANSITION: moduleErrorCode('materiel', 'INVALID_TRANSITION'),
  REQUEST_ALREADY_DECIDED: moduleErrorCode('materiel', 'REQUEST_ALREADY_DECIDED'),
  INTEGRATION_EXCEEDS_REQUEST: moduleErrorCode('materiel', 'INTEGRATION_EXCEEDS_REQUEST'),
} as const;

export const notFound = (message: string): ApiException =>
  ApiException.fromCatalogue(ErrorCode.RESOURCE_NOT_FOUND, null, message);

export const conflict = (
  code: string,
  message: string,
  detail?: Record<string, unknown>,
): ApiException => new ApiException(409, code, message, detail as never);

/** Erreur de contrainte d'unicité PostgreSQL remontée par Prisma. */
export const isUniqueViolation = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'P2002';
