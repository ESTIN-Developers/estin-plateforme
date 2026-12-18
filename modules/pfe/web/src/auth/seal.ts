import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

/**
 * Valeurs de cookies chiffrées et authentifiées (AES-256-GCM). Format :
 * `v1.<base64url(iv 12 octets | texte chiffré | étiquette 16 octets)>`.
 *
 * - la clé est dérivée du secret (HKDF-SHA256), jamais le secret lui-même ;
 * - l'usage (`purpose` : session, connexion en cours…) est lié au chiffré (données associées) :
 *   un cookie ne peut pas être présenté à la place d'un autre ;
 * - l'échéance est chiffrée avec la valeur : un cookie gardé au-delà de son `maxAge` est refusé.
 */

const VERSION = 'v1';
const IV_BYTES = 12;
const TAG_BYTES = 16;

const keys = new Map<string, Buffer>();

/** Clé AES-256 dérivée du secret (mise en cache par secret). */
export function deriveKey(secret: string): Buffer {
  let key = keys.get(secret);
  if (!key) {
    key = Buffer.from(hkdfSync('sha256', secret, 'estin-pfe-web', 'cookies-aes-256-gcm', 32));
    keys.set(secret, key);
  }
  return key;
}

export interface SealOptions {
  key: Buffer;
  purpose: string;
  maxAgeSeconds: number;
  now?: number;
}

export function seal(
  data: unknown,
  { key, purpose, maxAgeSeconds, now = Date.now() }: SealOptions,
) {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(Buffer.from(`${VERSION}:${purpose}`));
  const plaintext = JSON.stringify({ exp: now + maxAgeSeconds * 1000, data });
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const packed = Buffer.concat([iv, encrypted, cipher.getAuthTag()]);
  return `${VERSION}.${packed.toString('base64url')}`;
}

export interface UnsealOptions {
  key: Buffer;
  purpose: string;
  now?: number;
}

/** Valeur déchiffrée, ou `null` si absente, falsifiée, d'un autre usage ou échue. */
export function unseal<T>(
  value: string | null | undefined,
  { key, purpose, now = Date.now() }: UnsealOptions,
): T | null {
  if (!value?.startsWith(`${VERSION}.`)) return null;
  try {
    const packed = Buffer.from(value.slice(VERSION.length + 1), 'base64url');
    if (packed.length <= IV_BYTES + TAG_BYTES) return null;
    const iv = packed.subarray(0, IV_BYTES);
    const tag = packed.subarray(packed.length - TAG_BYTES);
    const encrypted = packed.subarray(IV_BYTES, packed.length - TAG_BYTES);
    const decipher = createDecipheriv('aes-256-gcm', key, iv, { authTagLength: TAG_BYTES });
    decipher.setAAD(Buffer.from(`${VERSION}:${purpose}`));
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString();
    const content = JSON.parse(plaintext) as { exp?: unknown; data?: unknown };
    if (typeof content.exp !== 'number' || content.exp <= now) return null;
    return (content.data ?? null) as T | null;
  } catch {
    return null;
  }
}
