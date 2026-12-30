import { HttpStatus } from '@nestjs/common';
import type { ApiErrorBody } from '@estin/shell-errors';
import { ApiException } from '@estin/shell-nest';

export const PfeIrisErrorCode = {
  INVALID_TRANSITION: 'PFE_IRIS_INVALID_TRANSITION',
  QUOTA_EXCEEDED: 'PFE_IRIS_QUOTA_EXCEEDED',
  CAPACITY_EXCEEDED: 'PFE_IRIS_CAPACITY_EXCEEDED',
  INVALID_PDF: 'PFE_IRIS_INVALID_PDF',
  FILE_TOO_LARGE: 'PFE_IRIS_FILE_TOO_LARGE',
  INCOMPLETE_DOSSIER: 'PFE_IRIS_INCOMPLETE_DOSSIER',
  SCHEDULE_CONFLICT: 'PFE_IRIS_SCHEDULE_CONFLICT',
  NOT_ELIGIBLE: 'PFE_IRIS_NOT_ELIGIBLE',
  REFERENCE_UNAVAILABLE: 'PFE_IRIS_REFERENCE_UNAVAILABLE',
  RESOURCE_NOT_FOUND: 'PFE_IRIS_RESOURCE_NOT_FOUND',
  VALIDATION_FAILED: 'PFE_IRIS_VALIDATION_FAILED',
  EMPTY_EXPORT: 'PFE_IRIS_EMPTY_EXPORT',
} as const;

export type PfeIrisErrorCode = (typeof PfeIrisErrorCode)[keyof typeof PfeIrisErrorCode];

export function pfeIrisError(
  status: HttpStatus,
  code: PfeIrisErrorCode,
  message: string,
  detail?: ApiErrorBody['detail'],
): ApiException {
  return new ApiException(status, code, message, detail ?? undefined);
}
