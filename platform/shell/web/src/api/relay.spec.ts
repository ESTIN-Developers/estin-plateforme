// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { relayToApi } from './relay';

const ORIGIN = 'http://localhost:3000';
const call = (
  init: RequestInit = {},
  accessToken?: string,
  upstream = Response.json({ ok: 1 }),
) => {
  const fetchImpl = vi.fn(async () => upstream);
  const response = relayToApi(new Request(`${ORIGIN}/api/v1/pfe/subjects?q=a%20b`, init), {
    appOrigin: ORIGIN,
    targetUrl: 'http://api:3333',
    accessToken,
    setCookies: ['estin_session.0=x; HttpOnly'],
    fetchImpl: fetchImpl as unknown as typeof fetch,
  });
  const sent = () => {
    const [url, options] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    return { url, headers: new Headers(options.headers) };
  };
  return { response, fetchImpl, sent };
};

describe('relais des appels des pages vers l’API', () => {
  it('ajoute le jeton de la session, sans transmettre les cookies', async () => {
    const { response, sent } = call(
      { headers: { cookie: 'estin_session.0=secret', authorization: 'Bearer forge' } },
      'jeton',
    );
    expect((await response).status).toBe(200);
    expect(sent().url).toBe('http://api:3333/api/v1/pfe/subjects?q=a%20b');
    expect(sent().headers.get('authorization')).toBe('Bearer jeton');
    expect(sent().headers.has('cookie')).toBe(false);
  });

  it('sans session, transmet l’Authorization reçu (client d’API)', async () => {
    const { response, sent } = call({ headers: { authorization: 'Bearer client' } });
    await response;
    expect(sent().headers.get('authorization')).toBe('Bearer client');
  });

  it('refuse une écriture venue d’un autre site, accepte celle de la coque', async () => {
    const foreign: Record<string, string>[] = [
      { 'sec-fetch-site': 'same-site' },
      { origin: 'http://evil.test' },
    ];
    for (const headers of foreign) {
      const { response, fetchImpl } = call({ method: 'POST', body: '{}', headers }, 'jeton');
      expect((await response).status).toBe(403);
      expect(fetchImpl).not.toHaveBeenCalled();
    }
    const own = call(
      { method: 'POST', body: '{}', headers: { 'sec-fetch-site': 'same-origin' } },
      'jeton',
    );
    expect((await own.response).status).toBe(200);
  });

  it('renvoie la session renouvelée, jamais les cookies de l’API ; garde le nom du fichier', async () => {
    const { response } = call(
      {},
      'jeton',
      new Response('pdf', {
        headers: { 'set-cookie': 'api=1', 'content-disposition': 'attachment; filename="a.pdf"' },
      }),
    );
    const { headers } = await response;
    expect(headers.getSetCookie()).toEqual(['estin_session.0=x; HttpOnly']);
    expect(headers.get('content-disposition')).toContain('a.pdf');
  });

  it('API injoignable : 503 au format commun', async () => {
    const response = await relayToApi(new Request(`${ORIGIN}/api/v1/pfe/health`), {
      appOrigin: ORIGIN,
      targetUrl: 'http://api:3333',
      accessToken: undefined,
      fetchImpl: (() => Promise.reject(new TypeError())) as unknown as typeof fetch,
    });
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
  });
});
