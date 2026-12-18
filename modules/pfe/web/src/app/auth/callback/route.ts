import type { NextRequest } from 'next/server';
import { appOrigin, isSecureOrigin, webConfig } from '../../../auth/config';
import { completeLogin } from '../../../auth/login-flow';
import { redirectTo } from '../../../auth/responses';
import {
  applyCookieWrites,
  clearCookie,
  cookieNames,
  sessionCookieNames,
  sessionCookieWrites,
  sessionKey,
} from '../../../auth/session';

/**
 * Retour de Keycloak : vérifie le `state`, échange le code (de serveur à serveur, avec le
 * vérificateur PKCE), ouvre la session (cookies chiffrés) et renvoie à la page demandée. En cas
 * d'échec : `/connexion?erreur=…`. Le cookie de la connexion en cours est toujours effacé.
 */
export async function GET(request: NextRequest) {
  const config = webConfig();
  const key = sessionKey();
  const secure = isSecureOrigin(appOrigin(request, config));
  const names = cookieNames(secure);
  const outcome = await completeLogin({
    config,
    key,
    params: request.nextUrl.searchParams,
    pendingCookie: request.cookies.get(names.login)?.value,
  });

  const response =
    outcome.status === 'ok'
      ? redirectTo(outcome.returnTo)
      : redirectTo(`/connexion?erreur=${outcome.reason}`);
  const writes = [clearCookie(names.login, secure, names.loginPath)];
  if (outcome.status === 'ok') {
    writes.push(
      ...sessionCookieWrites(outcome.session, {
        key,
        secure,
        existing: sessionCookieNames(request.cookies, secure),
      }),
    );
  }
  applyCookieWrites(response.cookies, writes);
  return response;
}
