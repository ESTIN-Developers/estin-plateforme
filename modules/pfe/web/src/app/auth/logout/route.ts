import type { NextRequest } from 'next/server';
import { isForeignWrite } from '../../../api/relay';
import { appOrigin, isSecureOrigin, webConfig } from '../../../auth/config';
import { endSessionUrl, revokeSession } from '../../../auth/oidc';
import { redirectTo } from '../../../auth/responses';
import {
  applyCookieWrites,
  clearSessionCookies,
  readSession,
  sessionCookieNames,
  sessionKey,
} from '../../../auth/session';

/**
 * Déconnexion (formulaire du menu du compte) : ferme la session Keycloak de serveur à serveur (au
 * mieux, voir `revokeSession`), efface la session de l'application, puis passe par la déconnexion
 * de Keycloak dans le navigateur (`id_token_hint`) et revient sur `/connexion`, d'où l'on peut se
 * connecter avec un autre compte. Refusée depuis un autre site (`Sec-Fetch-Site` ou `Origin`, voir
 * `isForeignWrite`).
 */
export async function POST(request: NextRequest) {
  const config = webConfig();
  const origin = appOrigin(request, config);
  if (isForeignWrite(request, origin)) return new Response(null, { status: 403 });
  const secure = isSecureOrigin(origin);
  const session = readSession(request.cookies, sessionKey(), { secure });
  if (session) await revokeSession(config, session.refreshToken);
  const response = redirectTo(
    endSessionUrl(config, {
      idTokenHint: session?.idToken,
      postLogoutRedirectUri: `${origin}/connexion`,
    }),
  );
  applyCookieWrites(
    response.cookies,
    clearSessionCookies(sessionCookieNames(request.cookies, secure), secure),
  );
  return response;
}
