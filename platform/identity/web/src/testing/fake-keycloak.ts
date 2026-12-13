/**
 * Faux Keycloak en mémoire pour les tests (aucun Docker) : découverte OIDC, JWKS, autorisation,
 * jetons (code + PKCE S256, rafraîchissement), révocation, déconnexion.
 * Les jetons ont la forme de ceux du realm `estin` (claims person_id, roles, department_id).
 */
import { createHash, generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { StaticJwks, type JsonWebKeySet } from '@estin/identity-core';

export interface FakeUser {
  personId: string;
  email: string;
  firstName: string;
  lastName: string;
  roles: string[];
  departmentId?: string;
  enabled?: boolean;
}

interface Grant {
  user: FakeUser;
  codeChallenge: string;
  nonce: string;
  redirectUri: string;
}

export interface FakeKeycloak {
  issuer: string;
  clientId: string;
  jwks: JsonWebKeySet;
  keys: StaticJwks;
  users: Map<string, FakeUser>;
  /** Jetons de rafraîchissement révoqués (déconnexion). */
  revoked: Set<string>;
  /** Durée de vie des jetons d'accès émis, en secondes. */
  accessTokenLifespan: number;
  /** Jeton d'accès signé pour un utilisateur (claims supplémentaires possibles). */
  accessTokenFor(user: FakeUser, extra?: Record<string, unknown>): string;
  close(): Promise<void>;
}

const CLIENT_ID = 'estin-shell';

export async function startFakeKeycloak(users: FakeUser[] = []): Promise<FakeKeycloak> {
  const kid = `fake-${randomUUID()}`;
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwks: JsonWebKeySet = {
    keys: [{ ...publicKey.export({ format: 'jwk' }), kid, use: 'sig', alg: 'RS256' }],
  };
  const codes = new Map<string, Grant>();
  const refreshTokens = new Map<string, { user: FakeUser }>();
  const revoked = new Set<string>();
  const byEmail = new Map(users.map((u) => [u.email, u]));

  const server: Server = createServer((req, res) => {
    void handle(req, res).catch((error: unknown) => {
      res.writeHead(500).end(String(error));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}`;
  const issuer = `${base}/realms/estin`;
  const oidcBase = `${issuer}/protocol/openid-connect`;

  const fake: FakeKeycloak = {
    issuer,
    clientId: CLIENT_ID,
    jwks,
    keys: new StaticJwks(jwks),
    users: byEmail,
    revoked,
    accessTokenLifespan: 300,
    accessTokenFor: (user, extra = {}) => signJwt(accessClaims(user, extra)),
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };

  function signJwt(payload: Record<string, unknown>): string {
    const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const input = `${encode({ alg: 'RS256', typ: 'JWT', kid })}.${encode(payload)}`;
    return `${input}.${sign('RSA-SHA256', Buffer.from(input), privateKey).toString('base64url')}`;
  }

  function accessClaims(user: FakeUser, extra: Record<string, unknown> = {}) {
    const now = Math.floor(Date.now() / 1000);
    return {
      iss: issuer,
      aud: ['estin-api', 'account'],
      sub: randomUUID(),
      typ: 'Bearer',
      azp: CLIENT_ID,
      iat: now,
      exp: now + fake.accessTokenLifespan,
      person_id: user.personId,
      preferred_username: user.personId,
      ...(user.roles.length ? { roles: user.roles } : {}),
      ...(user.departmentId ? { department_id: user.departmentId } : {}),
      name: `${user.firstName} ${user.lastName}`,
      given_name: user.firstName,
      family_name: user.lastName,
      email: user.email,
      email_verified: true,
      ...extra,
    };
  }

  function issueTokens(user: FakeUser, nonce?: string) {
    const now = Math.floor(Date.now() / 1000);
    const refreshToken = `rt-${randomUUID()}`;
    refreshTokens.set(refreshToken, { user });
    return {
      access_token: signJwt(accessClaims(user)),
      token_type: 'Bearer',
      expires_in: fake.accessTokenLifespan,
      refresh_token: refreshToken,
      scope: 'openid profile email',
      id_token: signJwt({
        iss: issuer,
        aud: CLIENT_ID,
        sub: user.personId,
        typ: 'ID',
        azp: CLIENT_ID,
        iat: now,
        exp: now + 300,
        ...(nonce ? { nonce } : {}),
        email: user.email,
      }),
    };
  }

  function json(res: ServerResponse, status: number, body: unknown) {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
  }

  async function readForm(req: IncomingMessage): Promise<URLSearchParams> {
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(chunk as Buffer);
    }
    return new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
  }

  async function handle(req: IncomingMessage, res: ServerResponse) {
    const url = new URL(req.url ?? '/', base);
    switch (url.pathname) {
      case '/realms/estin/.well-known/openid-configuration':
        return json(res, 200, {
          issuer,
          authorization_endpoint: `${oidcBase}/auth`,
          token_endpoint: `${oidcBase}/token`,
          jwks_uri: `${oidcBase}/certs`,
          revocation_endpoint: `${oidcBase}/revoke`,
          end_session_endpoint: `${oidcBase}/logout`,
          response_types_supported: ['code'],
          subject_types_supported: ['public'],
          id_token_signing_alg_values_supported: ['RS256'],
          code_challenge_methods_supported: ['S256'],
          token_endpoint_auth_methods_supported: ['none', 'client_secret_basic'],
        });
      case '/realms/estin/protocol/openid-connect/certs':
        return json(res, 200, jwks);
      case '/realms/estin/protocol/openid-connect/auth': {
        // Simule une saisie correcte du mot de passe de l'utilisateur `login_hint`.
        const user = byEmail.get(url.searchParams.get('login_hint') ?? '');
        const redirectUri = url.searchParams.get('redirect_uri') ?? '';
        const target = new URL(redirectUri);
        target.searchParams.set('state', url.searchParams.get('state') ?? '');
        if (!user || user.enabled === false) {
          target.searchParams.set('error', 'access_denied');
        } else {
          const code = `code-${randomUUID()}`;
          codes.set(code, {
            user,
            codeChallenge: url.searchParams.get('code_challenge') ?? '',
            nonce: url.searchParams.get('nonce') ?? '',
            redirectUri,
          });
          target.searchParams.set('code', code);
        }
        target.searchParams.set('iss', issuer);
        res.writeHead(302, { Location: target.href }).end();
        return;
      }
      case '/realms/estin/protocol/openid-connect/token': {
        const form = await readForm(req);
        if (form.get('client_id') !== CLIENT_ID) {
          return json(res, 401, { error: 'invalid_client' });
        }
        if (form.get('grant_type') === 'authorization_code') {
          const grant = codes.get(form.get('code') ?? '');
          codes.delete(form.get('code') ?? '');
          const challenge = createHash('sha256')
            .update(form.get('code_verifier') ?? '')
            .digest('base64url');
          if (
            !grant ||
            grant.codeChallenge !== challenge ||
            grant.redirectUri !== form.get('redirect_uri')
          ) {
            return json(res, 400, { error: 'invalid_grant' });
          }
          return json(res, 200, issueTokens(grant.user, grant.nonce));
        }
        if (form.get('grant_type') === 'refresh_token') {
          const token = form.get('refresh_token') ?? '';
          const entry = refreshTokens.get(token);
          // Compte désactivé ou session terminée : Keycloak refuse le renouvellement.
          if (!entry || revoked.has(token) || entry.user.enabled === false) {
            return json(res, 400, {
              error: 'invalid_grant',
              error_description: 'Session not active',
            });
          }
          return json(res, 200, issueTokens(entry.user));
        }
        return json(res, 400, { error: 'unsupported_grant_type' });
      }
      case '/realms/estin/protocol/openid-connect/revoke': {
        const form = await readForm(req);
        revoked.add(form.get('token') ?? '');
        res.writeHead(200).end();
        return;
      }
      default:
        res.writeHead(404).end();
    }
  }

  return fake;
}

/** Suit une redirection : renvoie l'en-tête `Location` d'une réponse 3xx. */
export function locationOf(response: Response): string {
  const location = response.headers.get('location');
  if (!location || response.status < 300 || response.status >= 400) {
    throw new Error(`Redirection attendue, reçu ${response.status}`);
  }
  return location;
}

/** Transforme les `Set-Cookie` d'une réponse en en-tête `Cookie` (cookies non expirés). */
export function cookieHeaderFrom(response: Response, previous = ''): string {
  const jar = new Map<string, string>();
  for (const part of previous.split(';')) {
    const index = part.indexOf('=');
    if (index > 0) {
      jar.set(part.slice(0, index).trim(), part.slice(index + 1).trim());
    }
  }
  for (const header of response.headers.getSetCookie()) {
    const [pair = ''] = header.split(';');
    const index = pair.indexOf('=');
    const name = pair.slice(0, index);
    const value = pair.slice(index + 1);
    if (/Max-Age=0/.test(header) || value === '') {
      jar.delete(name);
    } else {
      jar.set(name, value);
    }
  }
  return [...jar].map(([name, value]) => `${name}=${value}`).join('; ');
}
