/** Lecture et écriture des cookies sur des `Request` / `Response` standard (sans Next.js). */

export interface CookieOptions {
  maxAgeSeconds?: number;
  path?: string;
  secure: boolean;
}

/** Cookies d'une requête (`Cookie: a=1; b=2`). */
export function parseCookies(header: string | null): Map<string, string> {
  const cookies = new Map<string, string>();
  for (const part of (header ?? '').split(';')) {
    const index = part.indexOf('=');
    if (index <= 0) {
      continue;
    }
    const name = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (!cookies.has(name)) {
      try {
        cookies.set(name, decodeURIComponent(value));
      } catch {
        // Valeur mal encodée : ignorée.
      }
    }
  }
  return cookies;
}

/** En-tête `Set-Cookie` : toujours `HttpOnly` et `SameSite=Lax`. */
export function serializeCookie(name: string, value: string, options: CookieOptions): string {
  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${options.path ?? '/'}`];
  if (options.maxAgeSeconds !== undefined) {
    parts.push(`Max-Age=${Math.max(0, Math.floor(options.maxAgeSeconds))}`);
  }
  parts.push('HttpOnly', 'SameSite=Lax');
  if (options.secure) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

/** En-tête `Set-Cookie` qui supprime le cookie. */
export function expireCookie(name: string, options: Omit<CookieOptions, 'maxAgeSeconds'>): string {
  return serializeCookie(name, '', { ...options, maxAgeSeconds: 0 });
}

/**
 * Taille maximale d'un morceau : un navigateur garde au moins 4 096 octets par cookie
 * (nom et attributs compris). Une session (jetons Keycloak chiffrés) dépasse cette taille.
 */
export const COOKIE_CHUNK_SIZE = 3_800;
/** Nombre maximal de morceaux effacés lors d'une réécriture. */
export const MAX_COOKIE_CHUNKS = 6;

/** Découpe une valeur en cookies `nom.0`, `nom.1`… et efface les morceaux devenus inutiles. */
export function serializeChunkedCookie(
  name: string,
  value: string,
  options: CookieOptions,
): string[] {
  const chunks: string[] = [];
  for (let offset = 0; offset < value.length; offset += COOKIE_CHUNK_SIZE) {
    chunks.push(value.slice(offset, offset + COOKIE_CHUNK_SIZE));
  }
  if (chunks.length > MAX_COOKIE_CHUNKS) {
    throw new Error('Session trop volumineuse pour être stockée en cookie.');
  }
  const headers = chunks.map((chunk, index) => serializeCookie(`${name}.${index}`, chunk, options));
  for (let index = chunks.length; index < MAX_COOKIE_CHUNKS; index += 1) {
    headers.push(expireCookie(`${name}.${index}`, options));
  }
  return headers;
}

/** Recolle les morceaux `nom.0`, `nom.1`… ; `undefined` si absent. */
export function readChunkedCookie(cookies: Map<string, string>, name: string): string | undefined {
  let value = '';
  for (let index = 0; index < MAX_COOKIE_CHUNKS; index += 1) {
    const chunk = cookies.get(`${name}.${index}`);
    if (chunk === undefined) {
      break;
    }
    value += chunk;
  }
  return value === '' ? undefined : value;
}

/** Efface tous les morceaux d'un cookie découpé. */
export function expireChunkedCookie(
  name: string,
  options: Omit<CookieOptions, 'maxAgeSeconds'>,
): string[] {
  return Array.from({ length: MAX_COOKIE_CHUNKS }, (_, index) =>
    expireCookie(`${name}.${index}`, options),
  );
}
