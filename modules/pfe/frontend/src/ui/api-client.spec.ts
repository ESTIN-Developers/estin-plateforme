// @vitest-environment node
// Environnement Node : Response et Headers natifs, comme dans un navigateur.
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ApiClientError,
  apiGet,
  apiRequest,
  apiSend,
  isApiErrorBody,
  loginUrlFor,
  setSessionExpiredHandler,
} from './api-client';

function stubFetch(response: Response | (() => Promise<Response>)) {
  const fetch = vi.fn(typeof response === 'function' ? response : async () => response);
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

afterEach(() => {
  vi.unstubAllGlobals();
  setSessionExpiredHandler(null);
});

describe('apiGet', () => {
  it('renvoie le corps JSON d’une réponse réussie', async () => {
    const fetch = stubFetch(Response.json({ message: 'Bonjour' }));
    await expect(apiGet('/api/v1/pfe/sujets')).resolves.toEqual({ message: 'Bonjour' });
    const [path, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(path).toBe('/api/v1/pfe/sujets');
    expect(new Headers(init.headers).get('Accept')).toBe('application/json');
    expect(new Headers(init.headers).has('Content-Type')).toBe(false);
  });

  it('renvoie undefined pour une réponse 204', async () => {
    stubFetch(new Response(null, { status: 204 }));
    await expect(apiGet('/api/v1/pfe/avis/1')).resolves.toBeUndefined();
  });

  it('lève une ApiClientError au format commun', async () => {
    stubFetch(
      Response.json(
        {
          code: 'VALIDATION_FAILED',
          message: 'La requête contient des champs invalides.',
          detail: { fields: [{ path: 'title', rule: 'REQUIRED', message: 'Obligatoire.' }] },
        },
        { status: 422 },
      ),
    );
    const error = await apiGet('/api/v1/pfe/sujets').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiClientError);
    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({
      name: 'ApiClientError',
      status: 422,
      code: 'VALIDATION_FAILED',
      message: 'La requête contient des champs invalides.',
      detail: { fields: [{ path: 'title', rule: 'REQUIRED', message: 'Obligatoire.' }] },
    });
  });

  it('remplace une erreur hors format par INTERNAL_ERROR', async () => {
    stubFetch(new Response('<html>Bad Gateway</html>', { status: 502 }));
    const error = await apiGet('/api/v1/pfe/sujets').catch((e: unknown) => e);
    expect(error).toMatchObject({
      status: 502,
      code: 'INTERNAL_ERROR',
      message: 'Réponse inattendue du serveur.',
      detail: null,
    });
  });

  it('signale un serveur injoignable (statut 0)', async () => {
    stubFetch(() => Promise.reject(new TypeError('Failed to fetch')));
    const error = await apiGet('/api/v1/pfe/sujets').catch((e: unknown) => e);
    expect(error).toMatchObject({
      status: 0,
      code: 'SERVICE_UNAVAILABLE',
      message: 'Le serveur est injoignable. Vérifiez votre connexion et réessayez.',
    });
  });

  it('refuse un chemin hors /api/ sans appeler le serveur', async () => {
    const fetch = stubFetch(Response.json({}));
    await expect(apiGet('https://exemple.test/x')).rejects.toThrow("Chemin d'API attendu");
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('apiSend', () => {
  it('envoie le corps en JSON avec la méthode demandée', async () => {
    const fetch = stubFetch(Response.json({ id: 3 }, { status: 201 }));
    await expect(
      apiSend('POST', '/api/v1/pfe/candidatures', { subjectRef: 'PFE-2027-014' }),
    ).resolves.toEqual({
      id: 3,
    });
    const [, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{"subjectRef":"PFE-2027-014"}');
    expect(new Headers(init.headers).get('Content-Type')).toBe('application/json');
  });

  it('n’envoie pas de corps quand il n’y en a pas', async () => {
    const fetch = stubFetch(new Response(null, { status: 204 }));
    await apiSend('DELETE', '/api/v1/pfe/sujets/PFE-2027-014');
    const [, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.method).toBe('DELETE');
    expect(init.body).toBeUndefined();
    expect(new Headers(init.headers).has('Content-Type')).toBe(false);
  });
});

describe('apiRequest', () => {
  it('garde le Content-Type donné (dépôt multipart)', async () => {
    const fetch = stubFetch(Response.json({ ok: true }));
    await apiRequest('/api/v1/pfe/projets/1/pieces', {
      method: 'POST',
      body: 'corps',
      headers: { 'Content-Type': 'multipart/form-data; boundary=x' },
    });
    const [, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(new Headers(init.headers).get('Content-Type')).toBe('multipart/form-data; boundary=x');
    expect(new Headers(init.headers).get('Accept')).toBe('application/json');
  });
});

describe('isApiErrorBody', () => {
  it('reconnaît le format commun { code, message }', () => {
    expect(isApiErrorBody({ code: 'INTERNAL_ERROR', message: 'x' })).toBe(true);
    expect(isApiErrorBody({ message: 'x' })).toBe(false);
    expect(isApiErrorBody(null)).toBe(false);
    expect(isApiErrorBody('INTERNAL_ERROR')).toBe(false);
  });
});

describe('session expirée en cours de route (401 AUTH_TOKEN_*)', () => {
  const unauthorized = (code: string) =>
    Response.json({ code, message: 'Authentification requise.', detail: null }, { status: 401 });

  it('ouvre /connexion avec la page courante, et lève quand même l’erreur', async () => {
    const onExpired = vi.fn();
    setSessionExpiredHandler(onExpired);
    vi.stubGlobal('window', {
      location: { pathname: '/pfe/etudiant/sujets', search: '?page=2&q=r%C3%A9seau' },
    });
    for (const code of ['AUTH_TOKEN_MISSING', 'AUTH_TOKEN_INVALID', 'AUTH_TOKEN_EXPIRED']) {
      stubFetch(unauthorized(code));
      const error = await apiGet('/api/v1/pfe/sujets').catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ApiClientError);
      expect(error).toMatchObject({ status: 401, code });
    }
    expect(onExpired).toHaveBeenCalledTimes(3);
    const target = new URL(String(onExpired.mock.calls[0]?.[0]), 'http://localhost:3000');
    expect(target.pathname).toBe('/connexion');
    expect(target.searchParams.get('returnTo')).toBe('/pfe/etudiant/sujets?page=2&q=r%C3%A9seau');
  });

  it('par défaut, le navigateur change de page (window.location.assign)', async () => {
    const assign = vi.fn();
    vi.stubGlobal('window', { location: { pathname: '/pfe', search: '', assign } });
    stubFetch(unauthorized('AUTH_TOKEN_EXPIRED'));
    await apiSend('POST', '/api/v1/pfe/candidatures', {}).catch(() => undefined);
    expect(assign).toHaveBeenCalledWith('/connexion?returnTo=%2Fpfe');
  });

  it('ni hors navigateur, ni pour un autre refus (403, autre code 401)', async () => {
    const onExpired = vi.fn();
    setSessionExpiredHandler(onExpired);
    // Pas de `window` (environnement Node : rendu serveur).
    stubFetch(unauthorized('AUTH_TOKEN_MISSING'));
    await apiGet('/api/v1/pfe/sujets').catch(() => undefined);
    expect(onExpired).not.toHaveBeenCalled();

    vi.stubGlobal('window', { location: { pathname: '/pfe', search: '' } });
    stubFetch(
      Response.json(
        { code: 'AUTH_FORBIDDEN', message: 'Accès refusé.', detail: null },
        { status: 403 },
      ),
    );
    await apiGet('/api/v1/pfe/sujets').catch(() => undefined);
    stubFetch(unauthorized('AUTH_OTHER'));
    await apiGet('/api/v1/pfe/sujets').catch(() => undefined);
    expect(onExpired).not.toHaveBeenCalled();
  });

  it('page de retour : seulement une page /pfe', () => {
    expect(loginUrlFor({ pathname: '/pfe/avis', search: '' })).toBe(
      '/connexion?returnTo=%2Fpfe%2Favis',
    );
    expect(loginUrlFor({ pathname: '/pfe', search: '?x=1' })).toBe(
      '/connexion?returnTo=%2Fpfe%3Fx%3D1',
    );
    expect(loginUrlFor({ pathname: '/acces-refuse', search: '' })).toBe('/connexion');
    expect(loginUrlFor({ pathname: '/pfe-autre', search: '' })).toBe('/connexion');
  });
});
