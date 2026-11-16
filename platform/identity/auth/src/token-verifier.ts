import { verify } from 'node:crypto';
import type { AuthenticatedUser } from './authenticated-user.js';
import type { KeyResolver } from './jwks.js';
import type { IdentityAuthOptions } from './options.js';
import { isPlatformRole } from './roles.js';

const PERSON_ID_PATTERN = /^(etu|ens|adm|tst)-[0-9]{4}$/;

/** Jeton refusé. `reason` est un court texte en français, sans contenu du jeton. */
export class TokenError extends Error {
  override name = 'TokenError';

  constructor(
    readonly kind: 'invalid' | 'expired',
    readonly reason: string,
  ) {
    super(reason);
  }
}

/**
 * Vérifie un jeton d'accès Keycloak (RS256) et en extrait l'utilisateur courant.
 * Contrôles : format, algorithme, signature, `iss`, `aud`, `typ`, `exp`, `nbf`, `person_id`.
 * La signature est vérifiée avant tout autre claim : un jeton forgé n'apprend rien.
 */
export class TokenVerifier {
  constructor(
    private readonly options: IdentityAuthOptions,
    private readonly keys: KeyResolver,
    private readonly now: () => number = Date.now,
  ) {}

  async verify(token: string): Promise<AuthenticatedUser> {
    const parts = token.split('.');
    if (parts.length !== 3) {
      throw new TokenError('invalid', 'format');
    }
    const [encodedHeader = '', encodedPayload = '', signature = ''] = parts;

    const header = decodeSegment(encodedHeader);
    if (header['alg'] !== 'RS256') {
      throw new TokenError('invalid', 'algorithme');
    }
    const kid = header['kid'];
    if (typeof kid !== 'string') {
      throw new TokenError('invalid', 'clé');
    }
    const key = await this.keys.getKey(kid);
    if (!key) {
      throw new TokenError('invalid', 'clé');
    }
    const signed = verify(
      'RSA-SHA256',
      Buffer.from(`${encodedHeader}.${encodedPayload}`),
      key,
      Buffer.from(signature, 'base64url'),
    );
    if (!signed) {
      throw new TokenError('invalid', 'signature');
    }

    const claims = decodeSegment(encodedPayload);
    if (claims['iss'] !== this.options.issuer) {
      throw new TokenError('invalid', 'émetteur');
    }
    const aud = claims['aud'];
    const audiences = Array.isArray(aud) ? aud : [aud];
    if (!audiences.includes(this.options.audience)) {
      throw new TokenError('invalid', 'audience');
    }
    if (claims['typ'] !== 'Bearer') {
      throw new TokenError('invalid', 'type');
    }

    const nowSeconds = this.now() / 1000;
    const tolerance = this.options.clockToleranceSeconds;
    const exp = claims['exp'];
    if (typeof exp !== 'number') {
      throw new TokenError('invalid', 'expiration');
    }
    if (exp + tolerance <= nowSeconds) {
      throw new TokenError('expired', 'expiré');
    }
    const nbf = claims['nbf'];
    if (typeof nbf === 'number' && nbf - tolerance > nowSeconds) {
      throw new TokenError('invalid', 'pas encore valide');
    }

    const personId = claims['person_id'];
    if (typeof personId !== 'string' || !PERSON_ID_PATTERN.test(personId)) {
      throw new TokenError('invalid', 'person_id');
    }
    const roles = Array.isArray(claims['roles']) ? claims['roles'].filter(isPlatformRole) : [];
    const departmentId = claims['department_id'];
    const name = claims['name'];
    const username = claims['preferred_username'];
    const email = claims['email'];

    return {
      personId,
      roles: [...new Set(roles)],
      departmentId: typeof departmentId === 'string' ? departmentId : null,
      username: typeof username === 'string' ? username : personId,
      name: typeof name === 'string' ? name : personId,
      email: typeof email === 'string' ? email : null,
    };
  }
}

function decodeSegment(segment: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(Buffer.from(segment, 'base64url').toString('utf8'));
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
  } catch {
    // traité ci-dessous
  }
  throw new TokenError('invalid', 'format');
}
