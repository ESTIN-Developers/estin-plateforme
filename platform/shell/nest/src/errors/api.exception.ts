import { HttpException } from '@nestjs/common';
import { findCatalogueEntry, type ApiErrorBody, type ErrorDetail } from '@estin/shell-errors';

/**
 * Exception à lever dans un module pour renvoyer une erreur au format commun.
 *
 * @example
 * throw new ApiException(422, 'STAGES_OFFER_EXPIRED', "Cette offre n'accepte plus de candidatures.");
 * throw ApiException.fromCatalogue(ErrorCode.RESOURCE_NOT_FOUND, { id });
 */
export class ApiException extends HttpException {
  constructor(status: number, code: string, message: string, detail?: ErrorDetail) {
    const body: ApiErrorBody = detail === undefined ? { code, message } : { code, message, detail };
    super(body, status);
  }

  /** Erreur générique du catalogue, avec son statut et son message par défaut. */
  static fromCatalogue(code: string, detail?: ErrorDetail, message?: string): ApiException {
    const entry = findCatalogueEntry(code);
    if (!entry) {
      throw new Error(`Code absent du catalogue : ${code}`);
    }
    return new ApiException(entry.status, entry.code, message ?? entry.message, detail);
  }

  get body(): ApiErrorBody {
    return this.getResponse() as ApiErrorBody;
  }
}
