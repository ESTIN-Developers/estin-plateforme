import { Injectable, Logger, type NestMiddleware } from '@nestjs/common';
import type { AuthenticatedUser } from '@estin/identity-auth';
import { getRequestId } from '@estin/shell-nest';

interface AccessRequest {
  method: string;
  originalUrl: string;
  headers: Record<string, string | string[] | undefined>;
  user?: AuthenticatedUser;
}

/**
 * Journal d'accès technique (cahier des charges §7) : une ligne JSON par requête sur la sortie standard.
 * Ni paramètres de requête, ni corps, ni jeton, ni nom.
 */
@Injectable()
export class AccessLogMiddleware implements NestMiddleware {
  private readonly logger = new Logger('MaterielAccess');

  use(
    request: AccessRequest,
    response: { statusCode: number; on(event: 'finish', listener: () => void): unknown },
    next: () => void,
  ): void {
    const startedAt = performance.now();
    response.on('finish', () => {
      this.logger.log(
        JSON.stringify({
          method: request.method,
          path: request.originalUrl.split('?')[0],
          status: response.statusCode,
          durationMs: Math.round(performance.now() - startedAt),
          personId: request.user?.personId ?? null,
          requestId: getRequestId(request),
        }),
      );
    });
    next();
  }
}
