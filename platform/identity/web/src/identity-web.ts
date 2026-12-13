import {
  RemoteJwks,
  TokenVerifier,
  checkEstinEmail,
  isEstinEmail,
  type AuthenticatedUser,
} from '@estin/identity-core';
import type { IdentityWebConfig } from './config';
import {
  expireChunkedCookie,
  expireCookie,
  parseCookies,
  readChunkedCookie,
  serializeChunkedCookie,
  serializeCookie,
} from './cookies';
import type { LoginErrorCode } from './login-errors';
import {
  IdentityProviderUnavailableError,
  createKeycloakOidcProvider,
  pkce,
  type OidcProvider,
  type TokenSet,
} from './oidc-provider';
import { safeReturnTo } from './return-to';
import { Sealer } from './sealed';

/** Cookie de session (découpé en `estin_session.0`, `.1`… : les jetons Keycloak sont volumineux). */
export const SESSION_COOKIE = 'estin_session';
/** Cookie de la demande de connexion en cours (PKCE, state, nonce) : 10 min. */
export const LOGIN_TRANSACTION_COOKIE = 'estin_oidc';
const LOGIN_TRANSACTION_MAX_AGE = 600;
/** Le jeton d'accès est renouvelé un peu avant son expiration. */
const REFRESH_MARGIN_MS = 30_000;

/** Session de la coque : l'utilisateur vérifié et ses jetons. Jamais exposée au navigateur. */
export interface WebSession {
  user: AuthenticatedUser;
  accessToken: string;
  /** Horodatage (ms) d'expiration du jeton d'accès. */
  accessTokenExpiresAt: number;
  refreshToken?: string;
  idToken?: string;
}

export type AuthenticationResult =
  | {
      status: 'authenticated';
      session: WebSession;
      /** En-têtes `Set-Cookie` à renvoyer au navigateur (session renouvelée). */
      setCookies: string[];
      /** En-tête `Cookie` à transmettre à la suite du traitement (session renouvelée incluse). */
      cookieHeader: string;
    }
  | {
      status: 'anonymous';
      /** `session-ended` : la session existait mais Keycloak a refusé son renouvellement. */
      reason?: Extract<LoginErrorCode, 'session-ended' | 'unavailable'>;
      setCookies: string[];
    };

export interface IdentityWebDependencies {
  provider?: OidcProvider;
  verifier?: TokenVerifier;
  now?: () => number;
}

export interface IdentityWeb {
  readonly config: IdentityWebConfig;
  /** `GET`/`POST` sur `paths.login` : vérifie l'adresse @estin.dz puis redirige vers Keycloak. */
  login(request: Request): Promise<Response>;
  /** `GET` sur `paths.callback` : retour de Keycloak, ouverture de la session. */
  callback(request: Request): Promise<Response>;
  /** `POST` sur `paths.logout` : révoque les jetons, efface la session, déconnecte de Keycloak. */
  logout(request: Request): Promise<Response>;
  /** Session de la requête, renouvelée si le jeton d'accès arrive à expiration (pour le proxy). */
  authenticate(request: Request): Promise<AuthenticationResult>;
  /** Session lue dans un en-tête `Cookie`, sans renouvellement ; `undefined` si absente ou expirée. */
  readSession(cookieHeader: string | null): Promise<WebSession | undefined>;
  /** Réponse pour une requête non authentifiée : 401 JSON pour une API, sinon redirection. */
  unauthenticatedResponse(request: Request, result?: AuthenticationResult): Response;
}

/**
 * Connexion OIDC de la coque (A1-01) : code d'autorisation + PKCE auprès de Keycloak,
 * session chiffrée dans un cookie `HttpOnly` (le navigateur ne voit jamais les jetons).
 */
export function createIdentityWeb(
  config: IdentityWebConfig,
  dependencies: IdentityWebDependencies = {},
): IdentityWeb {
  const provider =
    dependencies.provider ??
    createKeycloakOidcProvider({ issuer: config.issuer, clientId: config.clientId });
  const verifier =
    dependencies.verifier ??
    new TokenVerifier(
      {
        issuer: config.issuer,
        audience: config.audience,
        jwksUrl: `${config.issuer}/protocol/openid-connect/certs`,
        clockToleranceSeconds: 30,
      },
      config.keys ?? new RemoteJwks(`${config.issuer}/protocol/openid-connect/certs`),
    );
  const now = dependencies.now ?? Date.now;
  const sealer = new Sealer(config.sessionSecret);
  const secure = config.baseUrl.startsWith('https://');
  const cookieOptions = { secure, path: '/' };
  const redirectUri = `${config.baseUrl}${config.paths.callback}`;

  const redirect = (location: string, setCookies: string[] = []): Response => {
    const headers = new Headers({ Location: location, 'Cache-Control': 'no-store' });
    for (const cookie of setCookies) {
      headers.append('Set-Cookie', cookie);
    }
    return new Response(null, { status: 303, headers });
  };

  const loginPageUrl = (error?: LoginErrorCode, returnTo?: string): string => {
    const url = new URL(config.paths.loginPage, config.baseUrl);
    if (error) {
      url.searchParams.set('erreur', error);
    }
    if (returnTo && returnTo !== config.paths.home) {
      url.searchParams.set('retour', returnTo);
    }
    // Adresse absolue : le proxy de Next.js refuse un `Location` relatif (« Invalid URL »).
    return url.href;
  };

  /** Ouvre une session à partir des jetons : le jeton d'accès doit respecter le contrat de P1. */
  const sessionFromTokens = async (
    tokens: TokenSet,
    previous?: WebSession,
  ): Promise<WebSession> => {
    const user = await verifier.verify(tokens.accessToken);
    const expiresIn = tokens.expiresIn ?? 300;
    const refreshToken = tokens.refreshToken ?? previous?.refreshToken;
    const idToken = tokens.idToken ?? previous?.idToken;
    return {
      user,
      accessToken: tokens.accessToken,
      accessTokenExpiresAt: now() + expiresIn * 1000,
      ...(refreshToken ? { refreshToken } : {}),
      ...(idToken ? { idToken } : {}),
    };
  };

  const sessionCookies = async (session: WebSession): Promise<string[]> =>
    serializeChunkedCookie(
      SESSION_COOKIE,
      await sealer.seal({ session }, config.sessionMaxAgeSeconds),
      { ...cookieOptions, maxAgeSeconds: config.sessionMaxAgeSeconds },
    );

  const clearSession = (): string[] => expireChunkedCookie(SESSION_COOKIE, cookieOptions);

  const readStoredSession = async (
    cookies: Map<string, string>,
  ): Promise<WebSession | undefined> => {
    const sealed = readChunkedCookie(cookies, SESSION_COOKIE);
    if (!sealed) {
      return undefined;
    }
    const payload = await sealer.unseal(sealed);
    const session = payload?.['session'] as WebSession | undefined;
    if (!session || typeof session.accessToken !== 'string' || !session.user) {
      return undefined;
    }
    return session;
  };

  const revokeQuietly = async (refreshToken: string | undefined): Promise<void> => {
    if (!refreshToken) {
      return;
    }
    try {
      await provider.revoke(refreshToken);
    } catch {
      // Best effort : la déconnexion locale a lieu quoi qu'il arrive.
    }
  };

  return {
    config,

    async login(request) {
      const url = new URL(request.url);
      let email: unknown = url.searchParams.get('email');
      let returnTo: unknown = url.searchParams.get('retour');
      if (request.method === 'POST') {
        const form = await request.formData().catch(() => undefined);
        email = form?.get('email') ?? email;
        returnTo = form?.get('retour') ?? returnTo;
      } else if (request.method !== 'GET') {
        return new Response(null, { status: 405, headers: { Allow: 'GET, POST' } });
      }
      const target = safeReturnTo(returnTo, config.paths.home);

      // Contrôle côté serveur (A1-01) : seules les adresses @estin.dz partent vers Keycloak.
      const check = checkEstinEmail(email);
      if (!check.ok) {
        return redirect(loginPageUrl(check.reason, target));
      }

      const codeVerifier = pkce.randomCodeVerifier();
      const state = pkce.randomState();
      const nonce = pkce.randomNonce();
      let authorizationUrl: URL;
      try {
        authorizationUrl = await provider.authorizationUrl({
          redirectUri,
          codeChallenge: await pkce.codeChallenge(codeVerifier),
          state,
          nonce,
          loginHint: check.email,
        });
      } catch {
        return redirect(loginPageUrl('unavailable', target));
      }
      const transaction = await sealer.seal(
        { codeVerifier, state, nonce, returnTo: target },
        LOGIN_TRANSACTION_MAX_AGE,
      );
      return redirect(authorizationUrl.href, [
        serializeCookie(LOGIN_TRANSACTION_COOKIE, transaction, {
          ...cookieOptions,
          maxAgeSeconds: LOGIN_TRANSACTION_MAX_AGE,
        }),
      ]);
    },

    async callback(request) {
      const url = new URL(request.url);
      const cookies = parseCookies(request.headers.get('cookie'));
      const clearTransaction = expireCookie(LOGIN_TRANSACTION_COOKIE, cookieOptions);
      const sealed = cookies.get(LOGIN_TRANSACTION_COOKIE);
      const transaction = sealed ? await sealer.unseal(sealed) : undefined;
      if (
        !transaction ||
        typeof transaction['codeVerifier'] !== 'string' ||
        typeof transaction['state'] !== 'string' ||
        typeof transaction['nonce'] !== 'string'
      ) {
        return redirect(loginPageUrl('expired'), [clearTransaction]);
      }
      const returnTo = safeReturnTo(transaction['returnTo'], config.paths.home);
      if (url.searchParams.has('error')) {
        return redirect(loginPageUrl('refused', returnTo), [clearTransaction]);
      }

      // L'adresse de retour est reconstruite sur l'adresse publique : identique à redirect_uri.
      const callbackUrl = new URL(`${config.paths.callback}${url.search}`, config.baseUrl);
      let session: WebSession;
      try {
        const tokens = await provider.exchangeCode(callbackUrl, {
          codeVerifier: transaction['codeVerifier'],
          state: transaction['state'],
          nonce: transaction['nonce'],
        });
        session = await sessionFromTokens(tokens);
        if (!isEstinEmail(session.user.email)) {
          // Défense en profondeur : le realm interdit déjà toute autre adresse.
          await revokeQuietly(session.refreshToken);
          return redirect(loginPageUrl('domain', returnTo), [clearTransaction]);
        }
      } catch (error) {
        const code = error instanceof IdentityProviderUnavailableError ? 'unavailable' : 'refused';
        return redirect(loginPageUrl(code, returnTo), [clearTransaction]);
      }
      return redirect(returnTo, [clearTransaction, ...(await sessionCookies(session))]);
    },

    async logout(request) {
      if (request.method !== 'POST') {
        return new Response(null, { status: 405, headers: { Allow: 'POST' } });
      }
      // Un formulaire d'un autre site ne peut pas déconnecter l'utilisateur.
      const origin = request.headers.get('origin');
      if (origin !== null && origin !== new URL(config.baseUrl).origin) {
        return new Response(null, { status: 403 });
      }
      const session = await readStoredSession(parseCookies(request.headers.get('cookie')));
      await revokeQuietly(session?.refreshToken);
      const afterLogout = new URL(config.paths.afterLogout, config.baseUrl).href;
      let location = afterLogout;
      if (session) {
        try {
          location = (
            await provider.endSessionUrl({
              postLogoutRedirectUri: afterLogout,
              ...(session.idToken ? { idTokenHint: session.idToken } : {}),
            })
          ).href;
        } catch {
          // Keycloak injoignable : la session locale est effacée, le jeton révoqué au mieux.
        }
      }
      return redirect(location, clearSession());
    },

    async authenticate(request) {
      const cookies = parseCookies(request.headers.get('cookie'));
      const session = await readStoredSession(cookies);
      if (!session) {
        return { status: 'anonymous', setCookies: [] };
      }
      if (session.accessTokenExpiresAt - REFRESH_MARGIN_MS > now()) {
        return {
          status: 'authenticated',
          session,
          setCookies: [],
          cookieHeader: request.headers.get('cookie') ?? '',
        };
      }
      if (!session.refreshToken) {
        return { status: 'anonymous', reason: 'session-ended', setCookies: clearSession() };
      }
      let renewed: WebSession;
      try {
        renewed = await sessionFromTokens(await provider.refresh(session.refreshToken), session);
      } catch (error) {
        if (error instanceof IdentityProviderUnavailableError) {
          return { status: 'anonymous', reason: 'unavailable', setCookies: [] };
        }
        // Session Keycloak terminée : déconnexion, compte désactivé (A1-02), durée maximale.
        return { status: 'anonymous', reason: 'session-ended', setCookies: clearSession() };
      }
      const setCookies = await sessionCookies(renewed);
      const updated = new Map(
        [...cookies].filter(([name]) => !name.startsWith(`${SESSION_COOKIE}.`)),
      );
      for (const header of setCookies) {
        const [pair = ''] = header.split(';');
        const index = pair.indexOf('=');
        const value = decodeURIComponent(pair.slice(index + 1));
        if (value !== '') {
          updated.set(pair.slice(0, index), value);
        }
      }
      const cookieHeader = [...updated]
        .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
        .join('; ');
      return { status: 'authenticated', session: renewed, setCookies, cookieHeader };
    },

    async readSession(cookieHeader) {
      const session = await readStoredSession(parseCookies(cookieHeader));
      return session && session.accessTokenExpiresAt > now() ? session : undefined;
    },

    unauthenticatedResponse(request, result) {
      const url = new URL(request.url);
      const ended = result?.status === 'anonymous' && result.reason === 'session-ended';
      const setCookies = result?.setCookies ?? [];
      const wantsJson =
        url.pathname.startsWith('/api/') ||
        (request.headers.get('accept') ?? '').includes('application/json');
      if (wantsJson) {
        const headers = new Headers({
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        for (const cookie of setCookies) {
          headers.append('Set-Cookie', cookie);
        }
        const body = ended
          ? {
              code: 'AUTH_TOKEN_EXPIRED',
              message: 'Votre session a expiré. Veuillez vous reconnecter.',
            }
          : {
              code: 'AUTH_TOKEN_MISSING',
              message: 'Vous devez vous connecter pour accéder à cette ressource.',
            };
        return new Response(JSON.stringify(body), { status: 401, headers });
      }
      return redirect(
        loginPageUrl(ended ? 'session-ended' : undefined, `${url.pathname}${url.search}`),
        setCookies,
      );
    },
  };
}
