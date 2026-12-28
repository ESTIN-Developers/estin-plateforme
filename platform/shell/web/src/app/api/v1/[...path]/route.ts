import { identityWeb } from '@estin/identity-web/next';
import { relayToApi } from '../../../../api/relay';

const CORE_DATA = '/api/v1/core-data/';

/** Appels des pages (`/api/v1/…`) : relayés avec le jeton de la session, renouvelé au besoin. */
async function relay(request: Request): Promise<Response> {
  const identity = identityWeb();
  const result = await identity.authenticate(request);
  const { pathname } = new URL(request.url);
  return relayToApi(request, {
    appOrigin: identity.config.baseUrl,
    targetUrl: pathname.startsWith(CORE_DATA)
      ? // Mock du référentiel de P2, tant que le noyau n'est pas servi par l'application hôte.
        (process.env['CORE_DATA_URL'] ?? 'http://localhost:4010')
      : (process.env['API_URL'] ?? 'http://localhost:3333'),
    accessToken: result.status === 'authenticated' ? result.session.accessToken : undefined,
    setCookies: result.setCookies,
  });
}

export { relay as DELETE, relay as GET, relay as PATCH, relay as POST, relay as PUT };
