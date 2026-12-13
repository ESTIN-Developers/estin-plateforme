/** Émetteur du realm de développement (docker-compose de P3). */
export const DEV_ISSUER_URL = 'http://localhost:8080/realms/estin';
export const DEFAULT_AUDIENCE = 'estin-api';
export const DEFAULT_CLOCK_TOLERANCE_SECONDS = 30;

export const IDENTITY_AUTH_OPTIONS = Symbol('IDENTITY_AUTH_OPTIONS');

export interface IdentityAuthOptions {
  /** Valeur attendue du claim `iss`. */
  issuer: string;
  /** Valeur que le claim `aud` doit contenir. */
  audience: string;
  /** Adresse des clés publiques (JWKS). */
  jwksUrl: string;
  /** Tolérance d'horloge sur `exp` et `nbf`, en secondes. */
  clockToleranceSeconds: number;
}

type Env = Record<string, string | undefined>;

/**
 * Options à partir des variables d'environnement, complétées ou remplacées par `overrides` :
 *
 * | Variable | Défaut |
 * |---|---|
 * | `IDENTITY_ISSUER_URL` | `http://localhost:8080/realms/estin` (obligatoire si `NODE_ENV=production`) |
 * | `IDENTITY_AUDIENCE` | `estin-api` |
 * | `IDENTITY_JWKS_URL` | `<émetteur>/protocol/openid-connect/certs` |
 * | `IDENTITY_CLOCK_TOLERANCE_SECONDS` | `30` |
 */
export function resolveIdentityAuthOptions(
  overrides: Partial<IdentityAuthOptions> = {},
  env: Env = process.env,
): IdentityAuthOptions {
  const issuer =
    overrides.issuer ??
    env['IDENTITY_ISSUER_URL'] ??
    (env['NODE_ENV'] === 'production' ? undefined : DEV_ISSUER_URL);
  if (!issuer) {
    throw new Error('IDENTITY_ISSUER_URL est obligatoire en production.');
  }

  const tolerance =
    overrides.clockToleranceSeconds ??
    parseTolerance(env['IDENTITY_CLOCK_TOLERANCE_SECONDS']) ??
    DEFAULT_CLOCK_TOLERANCE_SECONDS;

  return {
    issuer,
    audience: overrides.audience ?? env['IDENTITY_AUDIENCE'] ?? DEFAULT_AUDIENCE,
    jwksUrl:
      overrides.jwksUrl ??
      env['IDENTITY_JWKS_URL'] ??
      `${issuer.replace(/\/+$/, '')}/protocol/openid-connect/certs`,
    clockToleranceSeconds: tolerance,
  };
}

function parseTolerance(raw: string | undefined): number | undefined {
  if (raw === undefined || raw === '') {
    return undefined;
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0 || value > 300) {
    throw new Error('IDENTITY_CLOCK_TOLERANCE_SECONDS doit être un entier entre 0 et 300.');
  }
  return value;
}
