import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { downloadDocument } from './api';
import { fetchFile, fileNameOf } from './file-transfer';
import { ApiClientError, setSessionExpiredHandler } from './ui';

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  setSessionExpiredHandler(null);
});

describe('téléchargement de fichiers', () => {
  it('fait enregistrer la pièce sous le nom donné par le serveur', async () => {
    fetchMock.mockResolvedValue(
      new Response('%PDF-1.7', {
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition':
            'attachment; filename="PFE-2027-014_memoire_v2.pdf"; filename*=UTF-8\'\'PFE-2027-014_m%C3%A9moire_v2.pdf',
        },
      }),
    );
    const createObjectURL = vi.fn(() => 'blob:piece');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);

    await downloadDocument(12);

    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/v1/pfe/documents/12/file');
    expect(createObjectURL).toHaveBeenCalledOnce();
    expect(click).toHaveBeenCalledOnce();
    const link = click.mock.contexts[0] as HTMLAnchorElement;
    expect(link.download).toBe('PFE-2027-014_mémoire_v2.pdf');
    expect(link.getAttribute('href')).toBe('blob:piece');
    expect(link.isConnected).toBe(false);
  });

  it('lit le nom simple quand le serveur ne donne pas de nom étendu', () => {
    expect(fileNameOf('attachment; filename="journal_pfe.csv"')).toBe('journal_pfe.csv');
    expect(fileNameOf(null)).toBeNull();
  });

  it('session expirée pendant un téléchargement : page de connexion, et l’erreur est levée', async () => {
    const onExpired = vi.fn();
    setSessionExpiredHandler(onExpired);
    fetchMock.mockResolvedValue(
      Response.json(
        { code: 'AUTH_TOKEN_EXPIRED', message: 'Session expirée.', detail: null },
        { status: 401 },
      ),
    );
    const error = await fetchFile('/api/v1/pfe/projects/1/documents/2').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiClientError);
    expect(onExpired).toHaveBeenCalledWith(expect.stringMatching(/^\/connexion/));
  });
});
