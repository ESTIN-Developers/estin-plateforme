import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { FOREIGN_WRITE, isForeignWrite, relayToApi } from '../../../../api/relay';
import { appOrigin, isSecureOrigin, webConfig } from '../../../../auth/config';
import {
  applyCookieWrites,
  clearSessionCookies,
  needsRefresh,
  readSession,
  refreshSession,
  sessionCookieNames,
  sessionCookieWrites,
  sessionKey,
  type CookieWrite,
} from '../../../../auth/session';

/**
 * Relais des appels des pages (`/api/v1/…`) vers l'API PFE, avec le jeton de la session. Le jeton
 * est renouvelé ici quand il expire bientôt (le proxy ne couvre pas `/api` : il mettrait les dépôts
 * en mémoire, limités à 10 Mo) ; les nouveaux cookies repartent avec la réponse. Une écriture venue
 * d'un autre site est refusée (403).
 */
async function relay(request: NextRequest): Promise<Response> {
  const config = webConfig();
  const origin = appOrigin(request, config);
  if (isForeignWrite(request, origin)) return Response.json(FOREIGN_WRITE, { status: 403 });
  const key = sessionKey();
  const secure = isSecureOrigin(origin);
  const existing = sessionCookieNames(request.cookies, secure);

  let session = readSession(request.cookies, key, { secure });
  let writes: CookieWrite[] = [];
  if (session && needsRefresh(session)) {
    const refreshed = await refreshSession(session, config);
    if (refreshed.status === 'ok') {
      session = refreshed.session;
      writes = sessionCookieWrites(session, { key, secure, existing });
    } else if (refreshed.status === 'rejected') {
      // Session close chez Keycloak : l'appel part sans jeton, l'API répond 401.
      session = null;
      writes = clearSessionCookies(existing, secure);
    }
    // Keycloak injoignable : on garde le jeton actuel ; s'il a expiré, l'API répond 401.
  }

  const upstream = await relayToApi(request, {
    apiUrl: config.apiUrl,
    accessToken: session?.accessToken,
  });
  if (writes.length === 0) return upstream;
  const response = new NextResponse(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: upstream.headers,
  });
  applyCookieWrites(response.cookies, writes);
  return response;
}

export { relay as DELETE, relay as GET, relay as PATCH, relay as POST, relay as PUT };
