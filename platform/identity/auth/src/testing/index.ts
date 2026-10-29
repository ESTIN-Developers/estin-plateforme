import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import type { IdentityAuthModuleOptions } from '../identity-auth.module.js';
import { StaticJwks, type JsonWebKeySet } from '../jwks.js';
import { DEFAULT_AUDIENCE, DEV_ISSUER_URL } from '../options.js';
import { TEST_ACCOUNTS, type TestAccountId } from './test-accounts.js';

export * from './test-accounts.js';

export interface SignOptions {
  /** Durée de validité ; négative pour un jeton déjà expiré. Défaut : 900 s. */
  expiresInSeconds?: number;
  /** Remplace des champs de l'en-tête (ex. `{ alg: 'none' }` pour tester un refus). */
  header?: Record<string, unknown>;
}

export interface TestTokenIssuer {
  issuer: string;
  audience: string;
  /** Clés publiques au format JWKS (pour un serveur de maquettes, par exemple). */
  jwks: JsonWebKeySet;
  /** À passer à `IdentityAuthModule.forRoot(...)` dans un test. */
  moduleOptions: IdentityAuthModuleOptions;
  /** Jeton signé pour un compte de test : `tokenFor('ens-0009')`. */
  tokenFor(
    personId: TestAccountId,
    claims?: Record<string, unknown>,
    options?: SignOptions,
  ): string;
  /** Jeton signé avec des claims libres (complétés par iss, aud, typ, iat, exp). */
  sign(claims: Record<string, unknown>, options?: SignOptions): string;
}

/**
 * Émetteur de jetons pour les tests : une paire de clés RSA éphémère, aucun Keycloak nécessaire.
 * Les jetons ont la même forme que ceux du realm `estin` (voir docs/format-jwt.md).
 *
 * @example
 * const tokens = createTestTokenIssuer();
 * // dans Test.createTestingModule : imports: [IdentityAuthModule.forRoot(tokens.moduleOptions), MonModule]
 * await request(server).get('/api/v1/stages/offers').set('Authorization', `Bearer ${tokens.tokenFor('etu-0083')}`);
 */
export function createTestTokenIssuer(
  options: { issuer?: string; audience?: string } = {},
): TestTokenIssuer {
  const issuer = options.issuer ?? DEV_ISSUER_URL;
  const audience = options.audience ?? DEFAULT_AUDIENCE;
  const kid = `estin-test-${randomUUID()}`;
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwks: JsonWebKeySet = {
    keys: [{ ...publicKey.export({ format: 'jwk' }), kid, use: 'sig', alg: 'RS256' }],
  };

  const signToken = (claims: Record<string, unknown>, signOptions: SignOptions = {}): string => {
    const now = Math.floor(Date.now() / 1000);
    const header = { alg: 'RS256', typ: 'JWT', kid, ...signOptions.header };
    const payload = {
      iss: issuer,
      aud: [audience, 'account'],
      sub: randomUUID(),
      typ: 'Bearer',
      azp: 'estin-dev-cli',
      iat: now,
      exp: now + (signOptions.expiresInSeconds ?? 900),
      jti: randomUUID(),
      ...claims,
    };
    const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const input = `${encode(header)}.${encode(payload)}`;
    const signature = sign('RSA-SHA256', Buffer.from(input), privateKey).toString('base64url');
    return `${input}.${signature}`;
  };

  return {
    issuer,
    audience,
    jwks,
    moduleOptions: { issuer, audience, keys: new StaticJwks(jwks) },
    sign: signToken,
    tokenFor(personId, claims = {}, signOptions) {
      const account = TEST_ACCOUNTS.find((a) => a.personId === personId);
      if (!account) {
        throw new Error(`Compte de test inconnu : ${personId}`);
      }
      return signToken(
        {
          person_id: account.personId,
          preferred_username: account.personId,
          ...(account.roles.length > 0 ? { roles: account.roles } : {}),
          ...(account.departmentId ? { department_id: account.departmentId } : {}),
          name: `${account.firstName} ${account.lastName}`,
          given_name: account.firstName,
          family_name: account.lastName,
          email: account.email,
          email_verified: true,
          ...claims,
        },
        signOptions,
      );
    },
  };
}
