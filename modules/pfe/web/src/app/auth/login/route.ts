import type { NextRequest } from 'next/server';
import { appOrigin, isSecureOrigin, webConfig } from '../../../auth/config';
import { startLogin } from '../../../auth/login-flow';
import { redirectTo } from '../../../auth/responses';
import { applyCookieWrites, sessionKey } from '../../../auth/session';

/**
 * Début de la connexion : `state`, `nonce` et vérificateur PKCE dans un cookie chiffré de courte
 * durée, puis la page de connexion de Keycloak (code d'autorisation, défi S256).
 * `?returnTo=` : page où revenir, seulement une page `/pfe…` de l'application.
 */
export function GET(request: NextRequest) {
  const config = webConfig();
  const origin = appOrigin(request, config);
  const { location, cookie } = startLogin({
    config,
    origin,
    returnTo: request.nextUrl.searchParams.get('returnTo'),
    key: sessionKey(),
    secure: isSecureOrigin(origin),
  });
  const response = redirectTo(location, 302);
  applyCookieWrites(response.cookies, [cookie]);
  return response;
}
