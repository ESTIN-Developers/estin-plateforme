import type { WebConfig } from './config';
import { authorizeUrl, decodeJwtPayload, exchangeCode } from './oidc';
import { codeChallengeS256, createCodeVerifier, randomToken, sameSecret } from './pkce';
import { DEFAULT_RETURN_TO, safeReturnTo } from './return-to';
import { seal, unseal } from './seal';
import {
  CALLBACK_PATH,
  cookieNames,
  cookieOptions,
  LOGIN_MAX_AGE_SECONDS,
  LOGIN_PURPOSE,
  sessionFromTokens,
  type CookieWrite,
  type Session,
} from './session';

/**
 * Connexion en cours, gardée chiffrée dans `pfe_login` (`__Host-pfe_login` en HTTPS, voir
 * `cookieNames`) : 10 minutes, effacée au retour.
 */
interface PendingLogin {
  state: string;
  codeVerifier: string;
  nonce: string;
  returnTo: string;
  redirectUri: string;
}

/** Début de la connexion (`/auth/login`) : adresse de Keycloak et cookie de la connexion en cours. */
export function startLogin(options: {
  config: WebConfig;
  origin: string;
  returnTo: unknown;
  key: Buffer;
  secure: boolean;
}): { location: string; cookie: CookieWrite } {
  const pending: PendingLogin = {
    state: randomToken(),
    codeVerifier: createCodeVerifier(),
    nonce: randomToken(),
    returnTo: safeReturnTo(options.returnTo) ?? DEFAULT_RETURN_TO,
    redirectUri: `${options.origin}${CALLBACK_PATH}`,
  };
  const names = cookieNames(options.secure);
  return {
    location: authorizeUrl(options.config, {
      redirectUri: pending.redirectUri,
      state: pending.state,
      nonce: pending.nonce,
      codeChallenge: codeChallengeS256(pending.codeVerifier),
    }),
    cookie: {
      name: names.login,
      value: seal(pending, {
        key: options.key,
        purpose: LOGIN_PURPOSE,
        maxAgeSeconds: LOGIN_MAX_AGE_SECONDS,
      }),
      options: cookieOptions(options.secure, LOGIN_MAX_AGE_SECONDS, names.loginPath),
    },
  };
}

/**
 * Motif d'échec, affiché par `/connexion?erreur=` : `etat` (connexion expirée, interrompue ou
 * falsifiée), `refus` (Keycloak a refusé), `indisponible` (Keycloak injoignable).
 */
export type LoginFailure = 'etat' | 'refus' | 'indisponible';

export type LoginOutcome =
  { status: 'ok'; session: Session; returnTo: string } | { status: 'failed'; reason: LoginFailure };

/**
 * Jeton d'identité reçu de Keycloak (de serveur à serveur, signature non vérifiée : voir
 * `decodeJwtPayload`) : `nonce` de la connexion en cours, émis pour ce client (`aud` le contient,
 * ou `azp` le nomme), et non échu (`exp`, en secondes).
 */
function isIdTokenFor(
  idToken: string | undefined,
  expected: { config: WebConfig; nonce: string; now: number },
): boolean {
  const claims = decodeJwtPayload(idToken);
  if (!claims) return false;
  const { nonce, aud, azp, exp } = claims;
  if (typeof nonce !== 'string' || !sameSecret(nonce, expected.nonce)) return false;
  const clientId = expected.config.clientId;
  const audience = Array.isArray(aud) ? aud : [aud];
  if (!audience.includes(clientId) && azp !== clientId) return false;
  return typeof exp === 'number' && exp * 1000 > expected.now;
}

/**
 * Retour de Keycloak (`/auth/callback`) : vérifie le `state` (et l'émetteur s'il est donné,
 * RFC 9207), échange le code avec le vérificateur PKCE, puis vérifie le jeton d'identité (`nonce`,
 * client, échéance).
 */
export async function completeLogin(options: {
  config: WebConfig;
  key: Buffer;
  params: URLSearchParams;
  pendingCookie: string | undefined;
  fetchImpl?: typeof fetch;
  now?: number;
}): Promise<LoginOutcome> {
  const { config, params } = options;
  const now = options.now ?? Date.now();
  const pending = unseal<PendingLogin>(options.pendingCookie, {
    key: options.key,
    purpose: LOGIN_PURPOSE,
    now,
  });
  const state = params.get('state');
  if (!pending || !state || !sameSecret(state, pending.state)) {
    return { status: 'failed', reason: 'etat' };
  }
  const issuer = params.get('iss');
  if (issuer !== null && issuer.replace(/\/+$/, '') !== config.issuerUrl) {
    return { status: 'failed', reason: 'etat' };
  }
  if (params.has('error')) return { status: 'failed', reason: 'refus' };
  const code = params.get('code');
  if (!code) return { status: 'failed', reason: 'etat' };

  const result = await exchangeCode(
    config,
    { code, codeVerifier: pending.codeVerifier, redirectUri: pending.redirectUri },
    options.fetchImpl,
  );
  if (result.status === 'rejected') return { status: 'failed', reason: 'etat' };
  if (result.status === 'unavailable') return { status: 'failed', reason: 'indisponible' };

  if (!isIdTokenFor(result.tokens.idToken, { config, nonce: pending.nonce, now })) {
    return { status: 'failed', reason: 'etat' };
  }
  return {
    status: 'ok',
    session: sessionFromTokens(result.tokens, now),
    returnTo: safeReturnTo(pending.returnTo) ?? DEFAULT_RETURN_TO,
  };
}
