import { DEFAULT_AUDIENCE, DEV_ISSUER_URL, type KeyResolver } from '@estin/identity-core';

/** Client OIDC public de la coque, déclaré dans le realm `estin` (code d'autorisation + PKCE). */
export const DEFAULT_WEB_CLIENT_ID = 'estin-shell';
export const DEFAULT_WEB_BASE_URL = 'http://localhost:3000';

/** Chemins proposés à la coque (P3 crée les fichiers de route correspondants). */
export const DEFAULT_PATHS = {
  /** Page de connexion (formulaire « adresse @estin.dz »). */
  loginPage: '/connexion',
  /** Route qui vérifie l'adresse puis redirige vers Keycloak. */
  login: '/connexion/demarrer',
  /** URI de redirection OIDC (retour de Keycloak). */
  callback: '/connexion/retour',
  /** Déconnexion (POST uniquement). */
  logout: '/deconnexion',
  /** Page d'arrivée après connexion. */
  home: '/espace',
  /** Page d'arrivée après déconnexion. */
  afterLogout: '/',
} as const;

export type IdentityWebPaths = { [K in keyof typeof DEFAULT_PATHS]: string };

export interface IdentityWebConfig {
  /** Émetteur Keycloak (`iss`), ex. `http://localhost:8080/realms/estin`. */
  issuer: string;
  /** Audience exigée dans le jeton d'accès. */
  audience: string;
  /** Identifiant du client OIDC de la coque. */
  clientId: string;
  /** Adresse publique de la coque, sans `/` final : sert à construire l'URI de redirection. */
  baseUrl: string;
  /** Secret de chiffrement des cookies de session (32 caractères minimum). */
  sessionSecret: string;
  paths: IdentityWebPaths;
  /** Durée maximale d'une session côté coque, en secondes (alignée sur la session Keycloak). */
  sessionMaxAgeSeconds: number;
  /** Clés publiques de vérification des jetons ; par défaut, le JWKS de Keycloak. */
  keys?: KeyResolver;
}

type Env = Record<string, string | undefined>;

/**
 * Configuration à partir des variables d'environnement :
 *
 * | Variable | Défaut |
 * |---|---|
 * | `IDENTITY_ISSUER_URL` | `http://localhost:8080/realms/estin` (obligatoire en production) |
 * | `IDENTITY_AUDIENCE` | `estin-api` |
 * | `IDENTITY_WEB_CLIENT_ID` | `estin-shell` |
 * | `IDENTITY_WEB_BASE_URL` | `http://localhost:3000` (obligatoire en production) |
 * | `IDENTITY_SESSION_SECRET` | **aucun : obligatoire**, 32 caractères minimum |
 */
export function resolveIdentityWebConfig(
  overrides: Partial<IdentityWebConfig> = {},
  env: Env = process.env,
): IdentityWebConfig {
  const production = env['NODE_ENV'] === 'production';
  const issuer =
    overrides.issuer ?? env['IDENTITY_ISSUER_URL'] ?? (production ? undefined : DEV_ISSUER_URL);
  if (!issuer) {
    throw new Error('IDENTITY_ISSUER_URL est obligatoire en production.');
  }
  const baseUrl =
    overrides.baseUrl ??
    env['IDENTITY_WEB_BASE_URL'] ??
    (production ? undefined : DEFAULT_WEB_BASE_URL);
  if (!baseUrl) {
    throw new Error('IDENTITY_WEB_BASE_URL est obligatoire en production.');
  }
  const sessionSecret = overrides.sessionSecret ?? env['IDENTITY_SESSION_SECRET'];
  if (!sessionSecret || sessionSecret.length < 32) {
    throw new Error(
      'IDENTITY_SESSION_SECRET est obligatoire (32 caractères minimum). ' +
        'Générer une valeur : openssl rand -base64 32',
    );
  }
  return {
    issuer: issuer.replace(/\/+$/, ''),
    audience: overrides.audience ?? env['IDENTITY_AUDIENCE'] ?? DEFAULT_AUDIENCE,
    clientId: overrides.clientId ?? env['IDENTITY_WEB_CLIENT_ID'] ?? DEFAULT_WEB_CLIENT_ID,
    baseUrl: baseUrl.replace(/\/+$/, ''),
    sessionSecret,
    paths: { ...DEFAULT_PATHS, ...overrides.paths },
    sessionMaxAgeSeconds: overrides.sessionMaxAgeSeconds ?? 36_000,
    ...(overrides.keys ? { keys: overrides.keys } : {}),
  };
}
