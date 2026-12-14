import { ApiException } from '@estin/shell-nest';
import { ErrorCode, type FieldError, type FieldRule } from '@estin/shell-errors';
import type { PlatformRole } from '@estin/identity-auth';

/**
 * Erreur de validation au format commun : `422 VALIDATION_FAILED` avec `detail.fields[]`.
 * Le contrat impose `{ path, rule, message }` (voir `platform/shell/errors/error.schema.json`).
 */
export function invalid(path: string, rule: FieldRule, message: string): never {
  throw ApiException.fromCatalogue(ErrorCode.VALIDATION_FAILED, {
    fields: [{ path, rule, message }],
  });
}

/** `422 VALIDATION_FAILED` avec plusieurs champs (contrôles croisés). */
export function invalidFields(fields: readonly FieldError[]): never {
  throw ApiException.fromCatalogue(ErrorCode.VALIDATION_FAILED, { fields: [...fields] });
}

/** `409 RESOURCE_CONFLICT` sur une clé unique déjà utilisée. */
export function conflict(
  resource: string,
  field: string,
  value: string,
  message: string,
): never {
  throw ApiException.fromCatalogue(
    ErrorCode.RESOURCE_CONFLICT,
    { resource, field, value },
    message,
  );
}

/** `404 RESOURCE_NOT_FOUND`, avec l'identifiant demandé en détail. */
export function notFound(id: string): never {
  throw ApiException.fromCatalogue(ErrorCode.RESOURCE_NOT_FOUND, { id });
}

/** `403 AUTH_FORBIDDEN`, avec la liste des rôles qui auraient autorisé l'opération. */
export function forbidden(requiredRoles: readonly PlatformRole[]): never {
  throw ApiException.fromCatalogue(ErrorCode.AUTH_FORBIDDEN, {
    requiredRoles: [...requiredRoles],
  });
}

/** Valide un identifiant de chemin ou de requête ; sinon `422` avec la règle `FORMAT`. */
export function assertPattern(value: string, pattern: RegExp, path: string): void {
  if (!pattern.test(value)) {
    invalid(path, 'FORMAT', "Le format de l'identifiant est invalide.");
  }
}
