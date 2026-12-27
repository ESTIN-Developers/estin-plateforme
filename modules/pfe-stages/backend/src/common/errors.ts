import { ErrorCode, moduleErrorCode, type FieldError, type ErrorDetail } from '@estin/shell-errors';
import { ApiException } from '@estin/shell-nest';

/** Erreur métier du module : code `PFE_STAGES_<CAUSE>`. */
export function moduleError(
  status: number,
  cause: string,
  message: string,
  detail?: ErrorDetail,
): ApiException {
  return new ApiException(status, moduleErrorCode('pfe-stages', cause), message, detail);
}

export const notFound = (message: string) =>
  ApiException.fromCatalogue(ErrorCode.RESOURCE_NOT_FOUND, undefined, message);

export const forbidden = () => ApiException.fromCatalogue(ErrorCode.AUTH_FORBIDDEN);

export const validationFailed = (fields: FieldError[]) =>
  ApiException.fromCatalogue(ErrorCode.VALIDATION_FAILED, { fields });

/** Lève VALIDATION_FAILED s'il y a au moins une erreur. */
export function assertValid(fields: FieldError[]): void {
  if (fields.length > 0) throw validationFailed(fields);
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Un identifiant mal formé ne désigne rien : 404, sans interroger la base. */
export function assertUuid(id: string, message: string): void {
  if (!UUID.test(id)) throw notFound(message);
}
