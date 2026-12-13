import { EncryptJWT, jwtDecrypt } from 'jose';

/**
 * Chiffrement authentifié des cookies (JWE `dir` + `A256GCM`, bibliothèque `jose`).
 * La clé dérive de `IDENTITY_SESSION_SECRET` ; un cookie modifié ou expiré est refusé.
 */
export class Sealer {
  private key: Promise<Uint8Array>;

  constructor(secret: string) {
    this.key = crypto.subtle
      .digest('SHA-256', new TextEncoder().encode(`estin-identity-web:${secret}`))
      .then((digest) => new Uint8Array(digest));
  }

  async seal(payload: Record<string, unknown>, maxAgeSeconds: number): Promise<string> {
    return new EncryptJWT(payload)
      .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
      .setIssuedAt()
      .setExpirationTime(Math.floor(Date.now() / 1000) + maxAgeSeconds)
      .encrypt(await this.key);
  }

  /** Contenu déchiffré, ou `undefined` si le cookie est illisible, falsifié ou expiré. */
  async unseal(value: string): Promise<Record<string, unknown> | undefined> {
    try {
      const { payload } = await jwtDecrypt(value, await this.key, {
        keyManagementAlgorithms: ['dir'],
        contentEncryptionAlgorithms: ['A256GCM'],
      });
      return payload as Record<string, unknown>;
    } catch {
      return undefined;
    }
  }
}
