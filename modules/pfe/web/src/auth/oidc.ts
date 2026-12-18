import type { WebConfig } from './config';

/**
 * Échanges avec Keycloak (P1, realm `estin`), client public `estin-shell` : code d'autorisation +
 * PKCE S256. Le navigateur ne voit que les pages de Keycloak (`issuerUrl`) ; l'échange du code et le
 * rafraîchissement se font de serveur à serveur (`internalUrl`), les jetons ne passent jamais par le
 * navigateur.
 */

const OIDC = '/protocol/openid-connect';
const SCOPE = 'openid profile email';
const TOKEN_TIMEOUT_MS = 10_000;
/** La déconnexion n'attend pas Keycloak plus longtemps. */
const LOGOUT_TIMEOUT_MS = 3_000;

/** Réponse du point de jeton (champs utilisés). */
export interface TokenSet {
  accessToken: string;
  /** Durée de vie du jeton d'accès, en secondes. */
  expiresIn: number;
  refreshToken: string;
  /** Durée de vie du jeton de rafraîchissement (session Keycloak), en secondes. */
  refreshExpiresIn: number;
  idToken: string | undefined;
}

export type TokenResult =
  | { status: 'ok'; tokens: TokenSet }
  /** Keycloak refuse (code ou jeton de rafraîchissement invalide, expiré, session close). */
  | { status: 'rejected' }
  /** Keycloak injoignable ou réponse inattendue. */
  | { status: 'unavailable' };

type Fetch = typeof fetch;

export function authorizeUrl(
  config: WebConfig,
  request: { redirectUri: string; state: string; nonce: string; codeChallenge: string },
): string {
  const params = new URLSearchParams({
    client_id: config.clientId,
    response_type: 'code',
    scope: SCOPE,
    redirect_uri: request.redirectUri,
    state: request.state,
    nonce: request.nonce,
    code_challenge: request.codeChallenge,
    code_challenge_method: 'S256',
  });
  return `${config.issuerUrl}${OIDC}/auth?${params}`;
}

/**
 * Déconnexion de Keycloak (RP-Initiated Logout) : avec `id_token_hint`, Keycloak ferme la session
 * sans demander de confirmation et revient sur `post_logout_redirect_uri` ; on peut alors se
 * reconnecter avec un autre compte.
 */
export function endSessionUrl(
  config: WebConfig,
  request: { idTokenHint: string | undefined; postLogoutRedirectUri: string },
): string {
  const params = new URLSearchParams({
    client_id: config.clientId,
    post_logout_redirect_uri: request.postLogoutRedirectUri,
  });
  if (request.idTokenHint) params.set('id_token_hint', request.idTokenHint);
  return `${config.issuerUrl}${OIDC}/logout?${params}`;
}

/**
 * Fermeture de la session Keycloak de serveur à serveur, avec le jeton de rafraîchissement (client
 * public : `client_id` seul) : la session est close même si le navigateur ne suit pas la
 * redirection vers `endSessionUrl`. Au mieux : délai court, échec signalé dans le journal (sans le
 * jeton) mais sans effet sur la déconnexion de l'application. Keycloak répond 204.
 */
export async function revokeSession(
  config: WebConfig,
  refreshToken: string,
  fetchImpl: Fetch = fetch,
): Promise<void> {
  try {
    const response = await fetchImpl(`${config.internalUrl}${OIDC}/logout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: config.clientId, refresh_token: refreshToken }),
      cache: 'no-store',
      redirect: 'manual',
      signal: AbortSignal.timeout(LOGOUT_TIMEOUT_MS),
    });
    await response.body?.cancel();
    if (!response.ok) {
      console.warn(
        `[pfe-web] Déconnexion : Keycloak a répondu ${response.status} à la fermeture de session.`,
      );
    }
  } catch (error) {
    console.warn(
      `[pfe-web] Déconnexion : Keycloak injoignable pour fermer la session (${(error as Error).name}).`,
    );
  }
}

export function exchangeCode(
  config: WebConfig,
  request: { code: string; codeVerifier: string; redirectUri: string },
  fetchImpl: Fetch = fetch,
): Promise<TokenResult> {
  return requestTokens(
    config,
    {
      grant_type: 'authorization_code',
      code: request.code,
      code_verifier: request.codeVerifier,
      redirect_uri: request.redirectUri,
    },
    fetchImpl,
  );
}

export function refreshTokens(
  config: WebConfig,
  refreshToken: string,
  fetchImpl: Fetch = fetch,
): Promise<TokenResult> {
  return requestTokens(
    config,
    { grant_type: 'refresh_token', refresh_token: refreshToken },
    fetchImpl,
  );
}

async function requestTokens(
  config: WebConfig,
  form: Record<string, string>,
  fetchImpl: Fetch,
): Promise<TokenResult> {
  let response: Response;
  try {
    response = await fetchImpl(`${config.internalUrl}${OIDC}/token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: new URLSearchParams({ ...form, client_id: config.clientId }),
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS),
    });
  } catch {
    return { status: 'unavailable' };
  }
  // 400 `invalid_grant` (code déjà utilisé, session close…), 401 `invalid_client`.
  if (response.status === 400 || response.status === 401) return { status: 'rejected' };
  if (!response.ok) return { status: 'unavailable' };

  const body: unknown = await response.json().catch(() => null);
  const tokens = parseTokenResponse(body);
  return tokens ? { status: 'ok', tokens } : { status: 'unavailable' };
}

function parseTokenResponse(body: unknown): TokenSet | null {
  if (typeof body !== 'object' || body === null) return null;
  const value = body as Record<string, unknown>;
  const {
    access_token: accessToken,
    refresh_token: refreshToken,
    expires_in: expiresIn,
    refresh_expires_in: refreshExpiresIn,
    id_token: idToken,
    token_type: tokenType,
  } = value;
  if (typeof accessToken !== 'string' || !accessToken) return null;
  if (typeof refreshToken !== 'string' || !refreshToken) return null;
  if (typeof expiresIn !== 'number' || expiresIn <= 0) return null;
  if (typeof tokenType === 'string' && tokenType.toLowerCase() !== 'bearer') return null;
  return {
    accessToken,
    refreshToken,
    expiresIn,
    // 0 ou absent (jeton hors ligne) : la session suit alors le jeton d'accès.
    refreshExpiresIn:
      typeof refreshExpiresIn === 'number' && refreshExpiresIn > 0 ? refreshExpiresIn : expiresIn,
    idToken: typeof idToken === 'string' && idToken ? idToken : undefined,
  };
}

/**
 * Charge utile d'un JWT, sans vérifier sa signature : réservé aux jetons reçus directement de
 * Keycloak par le serveur (affichage du nom, choix de l'espace, `nonce`). L'API, elle, vérifie la
 * signature de chaque jeton d'accès.
 */
export function decodeJwtPayload(token: string | undefined): Record<string, unknown> | null {
  const payload = token?.split('.')[1];
  if (!payload) return null;
  try {
    const value: unknown = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}
