import type { INestApplication } from '@nestjs/common';
import { ErrorCode, findCatalogueEntry } from '@estin/shell-errors';
import { ApiExceptionFilter } from './errors/api-exception.filter.js';
import { requestIdMiddleware } from './request-id.js';

/** Préfixe commun de toutes les API : `/api/v1/<module>/…`. */
export const API_PREFIX = 'api/v1';

interface FallbackRequest {
  method: string;
  originalUrl?: string;
  url: string;
}

interface FallbackResponse {
  status(code: number): { json(body: unknown): unknown };
}

/**
 * NestJS ne traite les routes inconnues que sous le préfixe global ; ailleurs, Express répondrait
 * par une page HTML. L'application hôte ne sert rien hors de /api/v1 : 404 au format commun.
 */
function outsidePrefixMiddleware(req: FallbackRequest, res: FallbackResponse, next: () => void) {
  const path = (req.originalUrl ?? req.url).split('?')[0] ?? '';
  if (path === `/${API_PREFIX}` || path.startsWith(`/${API_PREFIX}/`)) {
    next();
    return;
  }
  res.status(404).json({
    code: ErrorCode.ROUTE_NOT_FOUND,
    message: findCatalogueEntry(ErrorCode.ROUTE_NOT_FOUND)?.message,
    detail: { method: req.method, path },
  });
}

/**
 * Configuration commune à l'application hôte et aux tests d'intégration des modules :
 * préfixe, X-Request-Id, format d'erreur commun.
 */
export function configureApp(app: INestApplication): INestApplication {
  app.setGlobalPrefix(API_PREFIX);
  app.use(requestIdMiddleware);
  app.use(outsidePrefixMiddleware);
  app.useGlobalFilters(new ApiExceptionFilter());
  return app;
}
