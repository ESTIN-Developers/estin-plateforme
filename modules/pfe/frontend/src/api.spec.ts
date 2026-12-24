// @vitest-environment node
// Environnement Node : FormData, File et Response natifs, comme dans un navigateur (ceux de jsdom ne
// sont pas reconnus par le Response de Node). L'enregistrement du fichier est testé dans
// file-transfer.spec.ts, sous jsdom.
import { readFileSync } from 'node:fs';
import { ApiClientError } from './ui';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createApplication,
  downloadDocument,
  getSubject,
  listCatalogSubjects,
  listNotifications,
  markAllNotificationsRead,
  uploadProjectDocument,
  withdrawApplication,
} from './api';

const fetchMock = vi.fn<typeof fetch>();

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

/** Chemin, méthode et en-têtes du n-ième appel à fetch. */
function call(index = 0) {
  const [path, init] = fetchMock.mock.calls[index] ?? [];
  return { path, init, headers: new Headers(init?.headers) };
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('client de l’API du module PFE', () => {
  it('expose une fonction par opération du contrat, sous le nom de son operationId', async () => {
    const api: Record<string, unknown> = await import('./api');
    const contract = readFileSync(new URL('../../contracts/openapi.yaml', import.meta.url), 'utf8');
    const operationIds = [...contract.matchAll(/operationId: (\w+)/g)].map((match) => match[1]);
    expect(operationIds.length).toBeGreaterThan(0);
    const missing = operationIds.filter((id) => typeof api[id ?? ''] !== 'function');
    expect(missing).toEqual([]);
  });

  it('construit la requête du catalogue sans les filtres vides', async () => {
    const page = { data: [], pagination: { page: 2, pageSize: 25, totalItems: 0, totalPages: 0 } };
    fetchMock.mockResolvedValue(json(200, page));

    await expect(
      listCatalogSubjects({ q: 'vision', domain: '', availability: 'open', page: 2 }),
    ).resolves.toEqual(page);
    expect(call().path).toBe('/api/v1/pfe/subjects/catalog?q=vision&availability=open&page=2');
  });

  it('encode la cote du sujet dans le chemin', async () => {
    fetchMock.mockResolvedValue(json(200, { ref: 'PFE-2027-014' }));
    await getSubject('PFE-2027-014');
    expect(call().path).toBe('/api/v1/pfe/subjects/PFE-2027-014');
  });

  it('envoie la candidature en JSON', async () => {
    fetchMock.mockResolvedValue(json(201, { id: 4 }));
    await createApplication({
      subjectRef: 'PFE-2027-014',
      message: 'Bonjour',
      conditionsAccepted: true,
    });
    const { path, init, headers } = call();
    expect(path).toBe('/api/v1/pfe/applications');
    expect(init?.method).toBe('POST');
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(JSON.parse(String(init?.body))).toEqual({
      subjectRef: 'PFE-2027-014',
      message: 'Bonjour',
      conditionsAccepted: true,
    });
  });

  it('retire une candidature sans corps de requête', async () => {
    fetchMock.mockResolvedValue(json(200, { id: 4, status: 'withdrawn' }));
    await withdrawApplication(4);
    const { path, init } = call();
    expect(path).toBe('/api/v1/pfe/applications/4/withdrawal');
    expect(init?.method).toBe('POST');
    expect(init?.body).toBeUndefined();
  });

  it('accepte une réponse 204 sans corps', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await expect(markAllNotificationsRead()).resolves.toBeUndefined();
    expect(call().path).toBe('/api/v1/pfe/notifications/read');
  });

  it('pagine les avis', async () => {
    fetchMock.mockResolvedValue(json(200, { data: [], pagination: {} }));
    await listNotifications({ page: 3, pageSize: 30 });
    expect(call().path).toBe('/api/v1/pfe/notifications?page=3&pageSize=30');
  });

  it('transforme une erreur au format commun en ApiClientError', async () => {
    fetchMock.mockResolvedValue(
      json(409, {
        code: 'PFE_CAMPAIGN_CLOSED',
        message: 'Les candidatures sont closes.',
        detail: null,
      }),
    );
    const error = await withdrawApplication(4).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiClientError);
    expect(error).toMatchObject({ status: 409, code: 'PFE_CAMPAIGN_CLOSED' });
  });

  it('dépose une pièce en multipart/form-data, par le client de la coque', async () => {
    fetchMock.mockResolvedValue(json(201, { id: 9, type: 'thesis', version: 1 }));
    const file = new File(['%PDF-1.7 contenu'], 'memoire.pdf', { type: 'application/pdf' });

    await uploadProjectDocument(7, { type: 'thesis', file });

    const { path, init, headers } = call();
    expect(path).toBe('/api/v1/pfe/projects/7/documents');
    expect(init?.method).toBe('POST');
    expect(headers.get('Content-Type')).toMatch(/^multipart\/form-data; boundary=/);
    expect(headers.get('Accept')).toBe('application/json');
    const body = await new Response(init?.body, { headers }).formData();
    expect(body.get('type')).toBe('thesis');
    expect(body.get('file')).toBeInstanceOf(File);
    expect(body.has('attestation')).toBe(false);
  });

  it('lève une ApiClientError quand le téléchargement est refusé', async () => {
    fetchMock.mockResolvedValue(
      json(403, {
        code: 'PFE_NOT_IN_SCOPE',
        message: 'Cette pièce ne vous concerne pas.',
        detail: null,
      }),
    );
    const error = await downloadDocument(12).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiClientError);
    expect(error).toMatchObject({ status: 403, message: 'Cette pièce ne vous concerne pas.' });
  });

  it('signale un serveur injoignable pendant un téléchargement', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    const error = await downloadDocument(12).catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 0, code: 'SERVICE_UNAVAILABLE' });
  });
});
