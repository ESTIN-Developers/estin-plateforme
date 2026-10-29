import {
  Catch,
  HttpException,
  HttpStatus,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import {
  ErrorCode,
  findCatalogueEntry,
  isApiErrorBody,
  type ApiErrorBody,
  type ErrorDetail,
} from '@estin/shell-errors';
import { getRequestId } from '../request-id.js';

interface HttpRequestLike {
  method: string;
  originalUrl?: string;
  url: string;
  headers: Record<string, string | string[] | undefined>;
}

interface HttpResponseLike {
  headersSent: boolean;
  status(code: number): HttpResponseLike;
  json(body: unknown): unknown;
}

/** Code générique correspondant à une HttpException de NestJS qui n'a pas le format commun. */
const CODE_BY_STATUS: Partial<Record<number, ErrorCode>> = {
  [HttpStatus.BAD_REQUEST]: ErrorCode.REQUEST_MALFORMED,
  [HttpStatus.UNAUTHORIZED]: ErrorCode.AUTH_TOKEN_MISSING,
  [HttpStatus.FORBIDDEN]: ErrorCode.AUTH_FORBIDDEN,
  [HttpStatus.NOT_FOUND]: ErrorCode.RESOURCE_NOT_FOUND,
  [HttpStatus.METHOD_NOT_ALLOWED]: ErrorCode.ROUTE_NOT_FOUND,
  [HttpStatus.CONFLICT]: ErrorCode.RESOURCE_CONFLICT,
  [HttpStatus.PAYLOAD_TOO_LARGE]: ErrorCode.PAYLOAD_TOO_LARGE,
  [HttpStatus.UNSUPPORTED_MEDIA_TYPE]: ErrorCode.REQUEST_MALFORMED,
  [HttpStatus.UNPROCESSABLE_ENTITY]: ErrorCode.VALIDATION_FAILED,
  [HttpStatus.TOO_MANY_REQUESTS]: ErrorCode.RATE_LIMITED,
  [HttpStatus.SERVICE_UNAVAILABLE]: ErrorCode.SERVICE_UNAVAILABLE,
};

/**
 * Filtre global : toute exception devient une réponse `{ code, message, detail }`.
 * - ApiException, ou HttpException dont le corps a déjà ce format (ex. guard de P1) : renvoyée telle quelle.
 * - Autre HttpException de NestJS : traduite vers le code générique du catalogue.
 * - Toute autre erreur : 500 INTERNAL_ERROR, sans rien révéler, avec requestId.
 */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('ApiExceptionFilter');

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<HttpRequestLike>();
    const response = http.getResponse<HttpResponseLike>();
    const { status, body } = toErrorBody(exception, request);

    if (status >= 500) {
      this.logger.error(
        `${request.method} ${request.originalUrl ?? request.url} → ${status} [${getRequestId(request)}]`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }
    if (!response.headersSent) {
      response.status(status).json(body);
    }
  }
}

export function toErrorBody(
  exception: unknown,
  request: HttpRequestLike,
): { status: number; body: ApiErrorBody } {
  const internal = () => ({
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    body: catalogueBody(ErrorCode.INTERNAL_ERROR, { requestId: getRequestId(request) }),
  });

  if (!(exception instanceof HttpException)) {
    return internal();
  }

  const status = exception.getStatus();
  const response = exception.getResponse();
  if (isApiErrorBody(response)) {
    return { status, body: response };
  }
  if (status >= 500 && status !== HttpStatus.SERVICE_UNAVAILABLE) {
    return internal();
  }
  if (status === HttpStatus.NOT_FOUND && isUnknownRoute(response)) {
    return {
      status,
      body: catalogueBody(ErrorCode.ROUTE_NOT_FOUND, {
        method: request.method,
        path: (request.originalUrl ?? request.url).split('?')[0] ?? '',
      }),
    };
  }
  return { status, body: catalogueBody(CODE_BY_STATUS[status] ?? ErrorCode.REQUEST_MALFORMED) };
}

/** Le routeur NestJS signale une route inconnue par « Cannot GET /chemin ». */
function isUnknownRoute(response: string | object): boolean {
  const message =
    typeof response === 'string' ? response : (response as { message?: unknown }).message;
  return typeof message === 'string' && /^Cannot [A-Z]+ /.test(message);
}

function catalogueBody(code: ErrorCode, detail: ErrorDetail = null): ApiErrorBody {
  const entry = findCatalogueEntry(code);
  return { code, message: entry?.message ?? code, detail };
}
