import { randomUUID } from 'node:crypto';

export const REQUEST_ID_HEADER = 'x-request-id';

interface RequestLike {
  headers: Record<string, string | string[] | undefined>;
}

interface ResponseLike {
  setHeader(name: string, value: string): unknown;
}

/** Reprend l'en-tête X-Request-Id posé par Caddy, ou en génère un, et le renvoie au client. */
export function requestIdMiddleware(req: RequestLike, res: ResponseLike, next: () => void): void {
  const incoming = req.headers[REQUEST_ID_HEADER];
  const requestId =
    typeof incoming === 'string' && /^[\w-]{8,64}$/.test(incoming) ? incoming : randomUUID();
  req.headers[REQUEST_ID_HEADER] = requestId;
  res.setHeader('X-Request-Id', requestId);
  next();
}

export function getRequestId(req: RequestLike): string {
  const value = req.headers[REQUEST_ID_HEADER];
  return typeof value === 'string' ? value : 'inconnu';
}
