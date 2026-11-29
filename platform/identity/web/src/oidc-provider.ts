import * as oidc from 'openid-client';

/** Jetons renvoyés par Keycloak. */
export interface TokenSet {
  accessToken: string;
  refreshToken?: string;
  idToken?: string;
  /** Durée de vie du jeton d'accès, en secondes. */
  expiresIn?: number;
}

export interface AuthorizationRequest {
  redirectUri: string;
  codeChallenge: string;
  state: string;
  nonce: string;
  /** Adresse pré-remplie sur la page de Keycloak. */
  loginHint?: string;
}

export interface AuthorizationChecks {
  codeVerifier: string;
  state: string;
  nonce: string;
}

/**
 * Ce dont la coque a besoin du serveur d'identité. Implémentation réelle :
 * `createKeycloakOidcProvider` (bibliothèque certifiée `openid-client`) ; les tests en fournissent une fausse.
 */
export interface OidcProvider {
  authorizationUrl(request: AuthorizationRequest): Promise<URL>;
  /** Échange le code reçu sur `callbackUrl` (vérifie `state`, PKCE, `nonce` et le jeton d'identité). */
  exchangeCode(callbackUrl: URL, checks: AuthorizationChecks): Promise<TokenSet>;
  refresh(refreshToken: string): Promise<TokenSet>;
  /** Révoque le jeton de rafraîchissement (fin de la session Keycloak associée). */
  revoke(refreshToken: string): Promise<void>;
  /** Adresse de déconnexion de Keycloak (met fin à la session SSO). */
  endSessionUrl(params: { idTokenHint?: string; postLogoutRedirectUri: string }): Promise<URL>;
}

/** Le serveur d'identité n'a pas pu être joint (réseau, Keycloak arrêté). */
export class IdentityProviderUnavailableError extends Error {
  override name = 'IdentityProviderUnavailableError';
}

export interface KeycloakOidcProviderOptions {
  issuer: string;
  clientId: string;
  /** Autorise `http://` (développement uniquement). Par défaut : vrai si l'émetteur est en http. */
  allowInsecureHttp?: boolean;
}

/** Fournisseur OIDC réel : Keycloak via `openid-client` (client public, PKCE S256). */
export function createKeycloakOidcProvider(options: KeycloakOidcProviderOptions): OidcProvider {
  const insecure = options.allowInsecureHttp ?? options.issuer.startsWith('http://');
  let configuration: Promise<oidc.Configuration> | undefined;

  const config = (): Promise<oidc.Configuration> => {
    configuration ??= oidc
      .discovery(new URL(options.issuer), options.clientId, undefined, oidc.None(), {
        execute: insecure ? [oidc.allowInsecureRequests] : [],
      })
      .catch((error: unknown) => {
        // Nouvel essai à la prochaine demande plutôt que de garder l'échec en cache.
        configuration = undefined;
        throw new IdentityProviderUnavailableError(
          `Découverte OIDC impossible (${options.issuer}) : ${error instanceof Error ? error.message : String(error)}`,
        );
      });
    return configuration;
  };

  const toTokenSet = (response: oidc.TokenEndpointResponse): TokenSet => ({
    accessToken: response.access_token,
    ...(response.refresh_token ? { refreshToken: response.refresh_token } : {}),
    ...(response.id_token ? { idToken: response.id_token } : {}),
    ...(typeof response.expires_in === 'number' ? { expiresIn: response.expires_in } : {}),
  });

  return {
    async authorizationUrl(request) {
      return oidc.buildAuthorizationUrl(await config(), {
        redirect_uri: request.redirectUri,
        scope: 'openid profile email',
        code_challenge: request.codeChallenge,
        code_challenge_method: 'S256',
        state: request.state,
        nonce: request.nonce,
        ui_locales: 'fr',
        ...(request.loginHint ? { login_hint: request.loginHint } : {}),
      });
    },
    async exchangeCode(callbackUrl, checks) {
      const response = await oidc.authorizationCodeGrant(await config(), callbackUrl, {
        pkceCodeVerifier: checks.codeVerifier,
        expectedState: checks.state,
        expectedNonce: checks.nonce,
        idTokenExpected: true,
      });
      return toTokenSet(response);
    },
    async refresh(refreshToken) {
      return toTokenSet(await oidc.refreshTokenGrant(await config(), refreshToken));
    },
    async revoke(refreshToken) {
      await oidc.tokenRevocation(await config(), refreshToken, {
        token_type_hint: 'refresh_token',
      });
    },
    async endSessionUrl(params) {
      return oidc.buildEndSessionUrl(await config(), {
        post_logout_redirect_uri: params.postLogoutRedirectUri,
        ...(params.idTokenHint ? { id_token_hint: params.idTokenHint } : {}),
      });
    },
  };
}

/** Utilitaires PKCE et anti-rejeu de `openid-client`, réexportés pour le flux de connexion. */
export const pkce = {
  randomCodeVerifier: () => oidc.randomPKCECodeVerifier(),
  codeChallenge: (verifier: string) => oidc.calculatePKCECodeChallenge(verifier),
  randomState: () => oidc.randomState(),
  randomNonce: () => oidc.randomNonce(),
};
