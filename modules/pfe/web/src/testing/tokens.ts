import type { WebConfig } from '../auth/config';
import type { Session } from '../auth/session';
import { deriveKey } from '../auth/seal';

/** Outils des tests : jetons factices (non signés), configuration et clé fixes. */

export const TEST_KEY = deriveKey('secret-de-test-de-l-application-web-pfe-0123456789');

export const TEST_CONFIG: WebConfig = {
  issuerUrl: 'http://localhost:8080/realms/estin',
  internalUrl: 'http://keycloak:8080/realms/estin',
  apiUrl: 'http://api.test:3333',
  clientId: 'estin-shell',
  origin: undefined,
};

const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

export const fakeJwt = (payload: Record<string, unknown>) =>
  `${part({ alg: 'RS256', typ: 'JWT' })}.${part(payload)}.signature-factice`;

export function testSession(overrides: Partial<Session> = {}, now = Date.now()): Session {
  return {
    accessToken: fakeJwt({ person_id: 'etu-0001', roles: ['student'], name: 'Lina Haddad' }),
    refreshToken: 'jeton-de-rafraichissement',
    idToken: fakeJwt({ nonce: 'n' }),
    accessExpiresAt: now + 900_000,
    expiresAt: now + 3_600_000,
    ...overrides,
  };
}

/** Réponse du point de jeton de Keycloak. */
export const tokenResponse = (overrides: Record<string, unknown> = {}) =>
  Response.json({
    access_token: fakeJwt({ person_id: 'etu-0001', roles: ['student'] }),
    expires_in: 900,
    refresh_token: 'nouveau-jeton-de-rafraichissement',
    refresh_expires_in: 3600,
    id_token: fakeJwt({
      nonce: 'n',
      aud: 'estin-shell',
      azp: 'estin-shell',
      exp: Math.floor(Date.now() / 1000) + 300,
    }),
    token_type: 'Bearer',
    ...overrides,
  });
