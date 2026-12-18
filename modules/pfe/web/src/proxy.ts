import { NextResponse, type NextRequest } from 'next/server';
import { appOrigin, isSecureOrigin, webConfig } from './auth/config';
import {
  applyCookieWrites,
  clearSessionCookies,
  needsRefresh,
  readSession,
  refreshSession,
  sessionCookieNames,
  sessionCookieWrites,
  sessionKey,
} from './auth/session';
import { REQUESTED_PATH_HEADER } from './frame/requested-path';

/**
 * Pages `/pfe/**` : sans session, renvoi vers `/connexion?returnTo=<page>` ; jeton d'accès bientôt
 * expiré, renouvellement avec le jeton de rafraîchissement. Les nouveaux cookies partent avec la
 * réponse et remplacent ceux de la requête, pour que la page rendue lise déjà la session renouvelée.
 * La page rendue reçoit aussi le chemin demandé (`REQUESTED_PATH_HEADER`), pour revenir à elle après
 * une connexion. `/api/v1` n'est pas couvert (voir sa route) : le proxy mettrait chaque dépôt en mémoire.
 */
export async function proxy(request: NextRequest) {
  const settings = webConfig();
  const key = sessionKey();
  const secure = isSecureOrigin(appOrigin(request, settings));
  const existing = sessionCookieNames(request.cookies, secure);

  const session = readSession(request.cookies, key, { secure });
  if (!session) return toLogin(request, existing, secure);
  if (!needsRefresh(session)) return forward(request);

  const refreshed = await refreshSession(session, settings);
  if (refreshed.status === 'rejected') return toLogin(request, existing, secure);
  // Keycloak injoignable : la page s'affiche ; ses appels d'API répondront 401 si le jeton a expiré.
  if (refreshed.status === 'unavailable') return forward(request);

  const writes = sessionCookieWrites(refreshed.session, { key, secure, existing });
  for (const write of writes) {
    if (write.value) request.cookies.set(write.name, write.value);
    else request.cookies.delete(write.name);
  }
  const response = forward(request);
  applyCookieWrites(response.cookies, writes);
  return response;
}

/**
 * Suite de la requête vers la page, avec ses en-têtes (cookies renouvelés compris) et le chemin
 * demandé, réécrit ici (N-10) : la mise en page en fait le retour après la connexion.
 */
function forward(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set(REQUESTED_PATH_HEADER, `${request.nextUrl.pathname}${request.nextUrl.search}`);
  return NextResponse.next({ request: { headers } });
}

function toLogin(request: NextRequest, existing: string[], secure: boolean) {
  const login = new URL('/connexion', request.url);
  login.searchParams.set('returnTo', `${request.nextUrl.pathname}${request.nextUrl.search}`);
  const response = NextResponse.redirect(login);
  response.headers.set('Cache-Control', 'no-store');
  applyCookieWrites(response.cookies, clearSessionCookies(existing, secure));
  return response;
}

export const config = {
  matcher: ['/pfe', '/pfe/:path*'],
};
