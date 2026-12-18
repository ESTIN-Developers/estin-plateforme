import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

/** Valeur aléatoire en base64url (32 octets : 43 caractères), pour `state`, `nonce` et le vérificateur. */
export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url');

/** Vérificateur PKCE (RFC 7636 §4.1) : 43 caractères parmi `[A-Za-z0-9-_]`. */
export const createCodeVerifier = () => randomToken(32);

/** Défi PKCE S256 (RFC 7636 §4.2) : BASE64URL(SHA256(ASCII(vérificateur))). */
export const codeChallengeS256 = (verifier: string) =>
  createHash('sha256').update(verifier, 'ascii').digest('base64url');

/** Comparaison à temps constant de deux chaînes (vérification du `state`, du `nonce`). */
export function sameSecret(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
