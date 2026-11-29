import { DEV_ISSUER_URL } from '@estin/identity-core';
import type { KeycloakDirectoryOptions } from './keycloak-account-directory.js';

type Env = Record<string, string | undefined>;

export const DEFAULT_ADMIN_CLIENT_ID = 'estin-identity-admin';

/**
 * Accès à l'API d'administration de Keycloak, à partir de l'environnement :
 *
 * | Variable | Défaut |
 * |---|---|
 * | `IDENTITY_KEYCLOAK_URL` | déduite de `IDENTITY_ISSUER_URL` (`http://localhost:8080`) |
 * | `IDENTITY_REALM` | déduit de `IDENTITY_ISSUER_URL` (`estin`) |
 * | `IDENTITY_ADMIN_CLIENT_ID` | `estin-identity-admin` |
 * | `IDENTITY_ADMIN_CLIENT_SECRET` | **aucun** : sans lui, l'API des comptes répond 503 |
 */
export function resolveKeycloakDirectoryOptions(env: Env = process.env): KeycloakDirectoryOptions {
  const issuer = env['IDENTITY_ISSUER_URL'] ?? DEV_ISSUER_URL;
  const match = /^(.*)\/realms\/([^/]+)\/?$/.exec(issuer);
  return {
    baseUrl: env['IDENTITY_KEYCLOAK_URL'] ?? match?.[1] ?? 'http://localhost:8080',
    realm: env['IDENTITY_REALM'] ?? match?.[2] ?? 'estin',
    clientId: env['IDENTITY_ADMIN_CLIENT_ID'] ?? DEFAULT_ADMIN_CLIENT_ID,
    clientSecret: env['IDENTITY_ADMIN_CLIENT_SECRET'] || undefined,
    rolesClientId: env['IDENTITY_AUDIENCE'] ?? 'estin-api',
  };
}
