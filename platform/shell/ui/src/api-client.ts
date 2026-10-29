import { isApiErrorBody, type ApiErrorBody } from '@estin/shell-errors';

/** Erreur d'API au format commun, levée par `apiGet`/`apiSend`. */
export class ApiClientError extends Error {
  readonly code: string;
  readonly status: number;
  readonly detail: ApiErrorBody['detail'];

  constructor(status: number, body: ApiErrorBody) {
    super(body.message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = body.code;
    this.detail = body.detail;
  }
}

/**
 * Appel d'API depuis une page de module, sur la même origine que la coque (`/api/v1/…`).
 * Point unique où la coque ajoutera le jeton d'accès quand l'authentification de P1 sera branchée :
 * les modules n'ont pas à gérer le jeton.
 */
export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!path.startsWith('/api/')) {
    throw new Error(`Chemin d'API attendu (/api/v1/…), reçu : ${path}`);
  }
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (init.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let response: Response;
  try {
    response = await fetch(path, { ...init, headers });
  } catch {
    throw new ApiClientError(0, {
      code: 'SERVICE_UNAVAILABLE',
      message: 'Le serveur est injoignable. Vérifiez votre connexion et réessayez.',
      detail: null,
    });
  }

  const body: unknown =
    response.status === 204 ? undefined : await response.json().catch(() => undefined);
  if (!response.ok) {
    throw new ApiClientError(
      response.status,
      isApiErrorBody(body)
        ? body
        : { code: 'INTERNAL_ERROR', message: 'Réponse inattendue du serveur.', detail: null },
    );
  }
  return body as T;
}

export const apiGet = <T>(path: string) => apiRequest<T>(path);

export const apiSend = <T>(
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown,
) => apiRequest<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
