import { describe, expect, it, vi } from 'vitest';
import { isForeignWrite, relayToApi } from './relay';

const API = 'http://api.test:3333';

function captureFetch(response: Response = Response.json({ ok: true })) {
  const calls: Request[] = [];
  const fetchImpl = vi.fn<typeof fetch>(async (input, init) => {
    calls.push(new Request(input, init));
    return response;
  });
  return { fetchImpl, calls };
}

describe('relais de l’API', () => {
  it('relaie vers PFE_API_URL (même chemin, même requête) en ajoutant le jeton de la session', async () => {
    const { fetchImpl, calls } = captureFetch();
    const request = new Request('http://localhost:3000/api/v1/pfe/subjects?page=2&q=r%C3%A9seau', {
      headers: {
        Accept: 'application/json',
        Cookie: 'pfe_session.0=secret; pfe_session.1=secret2',
        Authorization: 'Bearer jeton-forge-par-la-page',
        'X-Request-Id': 'requete-0001',
        Origin: 'http://localhost:3000',
      },
    });
    const response = await relayToApi(request, {
      apiUrl: API,
      accessToken: 'jeton-de-session',
      fetchImpl,
    });

    expect(response.status).toBe(200);
    const upstream = calls[0];
    expect(upstream?.url).toBe(`${API}/api/v1/pfe/subjects?page=2&q=r%C3%A9seau`);
    expect(upstream?.method).toBe('GET');
    expect(upstream?.headers.get('authorization')).toBe('Bearer jeton-de-session');
    expect(upstream?.headers.get('accept')).toBe('application/json');
    expect(upstream?.headers.get('x-request-id')).toBe('requete-0001');
    // Jamais les cookies de l'application vers l'API.
    expect(upstream?.headers.get('cookie')).toBe(null);
    expect(upstream?.headers.get('origin')).toBe(null);
  });

  it('sans session, relaie sans jeton (l’API répond 401) et ignore celui du navigateur', async () => {
    const { fetchImpl, calls } = captureFetch(
      Response.json(
        { code: 'AUTH_TOKEN_MISSING', message: 'Authentification requise.', detail: null },
        { status: 401 },
      ),
    );
    const response = await relayToApi(
      new Request('http://localhost:3000/api/v1/pfe/dashboard', {
        headers: { Authorization: 'Bearer jeton-forge' },
      }),
      { apiUrl: API, accessToken: undefined, fetchImpl },
    );
    expect(calls[0]?.headers.get('authorization')).toBe(null);
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ code: 'AUTH_TOKEN_MISSING' });
  });

  it('transmet le corps d’un dépôt en flux, avec son type et sa longueur', async () => {
    const { fetchImpl, calls } = captureFetch(new Response(null, { status: 201 }));
    const form = new FormData();
    form.append(
      'file',
      new Blob([new Uint8Array(1024)], { type: 'application/pdf' }),
      'memoire.pdf',
    );
    const encoded = new Response(form);
    const body = new Uint8Array(await encoded.arrayBuffer());
    const request = new Request('http://localhost:3000/api/v1/pfe/projects/7/documents', {
      method: 'POST',
      body,
      headers: {
        'Content-Type': encoded.headers.get('Content-Type') ?? '',
        'Content-Length': String(body.byteLength),
      },
    });
    const response = await relayToApi(request, { apiUrl: API, accessToken: 't', fetchImpl });

    expect(response.status).toBe(201);
    const init = fetchImpl.mock.calls[0]?.[1] as RequestInit & { duplex?: string };
    expect(init.duplex).toBe('half');
    expect(init.body).toBeInstanceOf(ReadableStream);
    expect(calls[0]?.headers.get('content-type')).toMatch(/^multipart\/form-data; boundary=/);
    expect(calls[0]?.headers.get('content-length')).toBe(String(body.byteLength));
    expect(new Uint8Array((await calls[0]?.arrayBuffer()) ?? [])).toEqual(body);
  });

  it('rend le statut, le corps et les en-têtes d’un export (Content-Disposition), sans les en-têtes de connexion', async () => {
    const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46]);
    const { fetchImpl } = captureFetch(
      new Response(pdf, {
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="affectations.pdf"; filename*=UTF-8''affectations.pdf`,
          'X-Request-Id': 'requete-0002',
          Connection: 'keep-alive',
          'Keep-Alive': 'timeout=5',
          'Set-Cookie': 'intrus=1',
        },
      }),
    );
    const response = await relayToApi(
      new Request('http://localhost:3000/api/v1/pfe/assignments/export.pdf'),
      { apiUrl: API, accessToken: 't', fetchImpl },
    );

    expect(response.headers.get('content-type')).toBe('application/pdf');
    expect(response.headers.get('content-disposition')).toContain('affectations.pdf');
    expect(response.headers.get('x-request-id')).toBe('requete-0002');
    expect(response.headers.get('connection')).toBe(null);
    expect(response.headers.get('keep-alive')).toBe(null);
    expect(response.headers.get('set-cookie')).toBe(null);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(pdf);
  });

  it('répond 503 au format commun quand l’API est injoignable', async () => {
    const response = await relayToApi(new Request('http://localhost:3000/api/v1/pfe/dashboard'), {
      apiUrl: API,
      accessToken: 't',
      fetchImpl: vi.fn<typeof fetch>(async () => {
        throw new TypeError('fetch failed');
      }),
    });
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      code: 'SERVICE_UNAVAILABLE',
      message: 'Le service est momentanément indisponible. Réessayez plus tard.',
      detail: null,
    });
  });

  describe('écriture venue d’un autre site (isForeignWrite)', () => {
    const APP = 'http://localhost:3000';
    const request = (method: string, headers: Record<string, string> = {}) =>
      new Request(`${APP}/api/v1/pfe/applications`, { method, headers });

    it('Sec-Fetch-Site présent : seules same-origin et none passent', () => {
      expect(isForeignWrite(request('POST', { 'Sec-Fetch-Site': 'cross-site' }), APP)).toBe(true);
      expect(isForeignWrite(request('DELETE', { 'Sec-Fetch-Site': 'same-site' }), APP)).toBe(true);
      expect(isForeignWrite(request('POST', { 'Sec-Fetch-Site': 'same-origin' }), APP)).toBe(false);
      expect(isForeignWrite(request('PUT', { 'Sec-Fetch-Site': 'none' }), APP)).toBe(false);
    });

    it('Sec-Fetch-Site absent : Origin doit être l’origine de l’application', () => {
      expect(isForeignWrite(request('POST', { Origin: APP }), APP)).toBe(false);
      expect(isForeignWrite(request('POST', { Origin: 'http://localhost:4000' }), APP)).toBe(true);
      expect(isForeignWrite(request('PATCH', { Origin: 'https://evil.example' }), APP)).toBe(true);
      // Page opaque (bac à sable, `data:`…).
      expect(isForeignWrite(request('POST', { Origin: 'null' }), APP)).toBe(true);
      // Même hôte, autre schéma : autre origine.
      expect(
        isForeignWrite(request('POST', { Origin: 'https://pfe.example' }), 'http://pfe.example'),
      ).toBe(true);
    });

    it('ni Sec-Fetch-Site ni Origin : client hors navigateur, l’API exige de toute façon le jeton', () => {
      expect(isForeignWrite(request('POST'), APP)).toBe(false);
    });

    it('lecture (GET, HEAD, OPTIONS) : jamais refusée', () => {
      expect(isForeignWrite(request('GET', { 'Sec-Fetch-Site': 'cross-site' }), APP)).toBe(false);
      expect(isForeignWrite(request('HEAD', { Origin: 'https://evil.example' }), APP)).toBe(false);
    });
  });
});
