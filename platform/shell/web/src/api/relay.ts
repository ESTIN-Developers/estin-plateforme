/**
 * Relais `/api/v1/…` des pages vers l'API hôte, avec le jeton de la session (P1). Les pages appellent
 * la coque ; le jeton reste dans le cookie chiffré et n'est ajouté qu'ici, côté serveur. Corps en
 * flux dans les deux sens (dépôts de fichiers, exports), statut et en-têtes de réponse conservés.
 */

/** En-têtes transmis à l'API ; jamais les cookies de la coque. */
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
 * Écriture venue d'un autre site (ou d'un site voisin, où les cookies `SameSite=Lax` partent
 * encore) : refusée, sinon le relais y ajouterait le jeton. Sans `Sec-Fetch-Site` ni `Origin`, le
 * client n'est pas un navigateur : il passe, l'API exige de toute façon un jeton.
 */
export function isForeignWrite(request: Request, appOrigin: string): boolean {
  if (SAFE_METHODS.has(request.method)) return false;
  const site = request.headers.get('sec-fetch-site');
  if (site !== null) return site !== 'same-origin' && site !== 'none';
  const origin = request.headers.get('origin');
  return origin !== null && origin !== appOrigin;
}

const error = (status: number, code: string, message: string) =>
  Response.json({ code, message, detail: null }, { status });

export interface RelayOptions {
  /** Adresse publique de la coque (origine attendue des écritures). */
  appOrigin: string;
  /** Adresse du service visé, sans chemin. */
  targetUrl: string;
  /** Jeton de la session ; sans session, l'`Authorization` reçu est transmis (clients d'API). */
  accessToken: string | undefined;
  /** `Set-Cookie` d'une session renouvelée, à renvoyer au navigateur. */
  setCookies?: readonly string[];
  fetchImpl?: typeof fetch;
}

export async function relayToApi(request: Request, options: RelayOptions): Promise<Response> {
  if (isForeignWrite(request, options.appOrigin)) {
    return error(
      403,
      'AUTH_FORBIDDEN',
      "Requête refusée : elle ne vient pas d'une page de l'application.",
    );
  }
  const source = new URL(request.url);
  const headers = new Headers();
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  const authorization = options.accessToken
    ? `Bearer ${options.accessToken}`
    : request.headers.get('authorization');
  if (authorization) headers.set('authorization', authorization);

  const hasBody = !['GET', 'HEAD'].includes(request.method) && request.body !== null;
  const init: RequestInit & { duplex: 'half' } = {
    method: request.method,
    headers,
    body: hasBody ? request.body : undefined,
    duplex: 'half',
    redirect: 'manual',
    cache: 'no-store',
    signal: request.signal,
  };

  let upstream: Response;
  try {
    upstream = await (options.fetchImpl ?? fetch)(
      `${options.targetUrl}${source.pathname}${source.search}`,
      init,
    );
  } catch {
    return error(
      503,
      'SERVICE_UNAVAILABLE',
      'Le service est momentanément indisponible. Réessayez plus tard.',
    );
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
  for (const cookie of options.setCookies ?? []) responseHeaders.append('Set-Cookie', cookie);
  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: responseHeaders,
  });
}
