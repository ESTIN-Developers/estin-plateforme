/**
 * Relais `/api/v1/…` → API PFE (`PFE_API_URL`) : les pages appellent la même origine que
 * l'application, le relais ajoute le jeton d'accès de la session. Corps en flux dans les deux sens
 * (dépôts de 50 Mo, exports PDF/Excel/CSV), statut et en-têtes de réponse conservés
 * (`Content-Type`, `Content-Disposition`…).
 *
 * Vers l'API ne partent que les en-têtes utiles, jamais les cookies de l'application ni un
 * `Authorization` venu du navigateur.
 */

const FORWARDED_REQUEST_HEADERS = [
  'accept',
  'accept-language',
  'content-type',
  'content-length',
  'if-match',
  'if-none-match',
  'if-modified-since',
  'if-unmodified-since',
  'range',
  'x-request-id',
];

/** En-têtes propres à une connexion (RFC 9110 §7.6.1), et les cookies : jamais relayés. */
const DROPPED_RESPONSE_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'proxy-connection',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'set-cookie',
]);

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Écriture (POST, PUT, PATCH, DELETE) venue d'un autre site, ou d'un site voisin (autre port de
 * `localhost`, autre sous-domaine) : les cookies `SameSite=Lax` partent encore entre sites voisins,
 * le relais y ajouterait le jeton. Passent seulement :
 * - `Sec-Fetch-Site: same-origin` (pages de l'application) ou `none` (action de l'utilisateur) ;
 * - sans `Sec-Fetch-Site` (navigateur ancien), un en-tête `Origin` égal à l'origine de
 *   l'application (`appOrigin`) ;
 * - sans aucun des deux : client hors navigateur (ligne de commande), qui n'a pas les cookies de
 *   l'utilisateur ; l'API exige de toute façon le jeton.
 */
export function isForeignWrite(request: Request, appOrigin: string): boolean {
  if (SAFE_METHODS.has(request.method)) return false;
  const site = request.headers.get('sec-fetch-site');
  if (site !== null) return site !== 'same-origin' && site !== 'none';
  const origin = request.headers.get('origin');
  return origin !== null && origin !== appOrigin;
}

export const FOREIGN_WRITE = {
  code: 'AUTH_FORBIDDEN',
  message: "Requête refusée : elle ne vient pas d'une page de l'application.",
  detail: null,
};

const UNAVAILABLE = {
  code: 'SERVICE_UNAVAILABLE',
  message: 'Le service est momentanément indisponible. Réessayez plus tard.',
  detail: null,
};

export interface RelayOptions {
  apiUrl: string;
  /** Jeton d'accès de la session ; sans session, l'appel part sans jeton et l'API répond 401. */
  accessToken: string | undefined;
  fetchImpl?: typeof fetch;
}

export async function relayToApi(request: Request, options: RelayOptions): Promise<Response> {
  const source = new URL(request.url);
  const target = `${options.apiUrl}${source.pathname}${source.search}`;

  const headers = new Headers();
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  if (options.accessToken) headers.set('authorization', `Bearer ${options.accessToken}`);

  const hasBody = request.method !== 'GET' && request.method !== 'HEAD' && request.body !== null;
  const init: RequestInit & { duplex?: 'half' } = {
    method: request.method,
    headers,
    body: hasBody ? request.body : undefined,
    // Corps en flux : exigé par fetch (undici) pour un ReadableStream.
    duplex: 'half',
    redirect: 'manual',
    cache: 'no-store',
    signal: request.signal,
  };

  let upstream: Response;
  try {
    upstream = await (options.fetchImpl ?? fetch)(target, init);
  } catch {
    return Response.json(UNAVAILABLE, { status: 503 });
  }

  const responseHeaders = new Headers();
  upstream.headers.forEach((value, name) => {
    if (!DROPPED_RESPONSE_HEADERS.has(name.toLowerCase())) responseHeaders.append(name, value);
  });
  // fetch décompresse le corps : l'encodage et la longueur d'origine ne valent plus.
  if (responseHeaders.has('content-encoding')) {
    responseHeaders.delete('content-encoding');
    responseHeaders.delete('content-length');
  }
  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: responseHeaders,
  });
}
