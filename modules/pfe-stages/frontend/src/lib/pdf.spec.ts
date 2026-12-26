import { describe, expect, it, vi } from 'vitest';
import { apiFailure, fakeApi } from '../testing/fake-api';
import { pdfFile } from '../testing/pfe';
import { formatSize, MAX_PDF_BYTES, pdfProblem, uploadPdf } from './pdf';

const sized = (bytes: number) => {
  const file = pdfFile();
  Object.defineProperty(file, 'size', { value: bytes });
  return file;
};

describe('vérification d’un PDF avant l’envoi', () => {
  it.each([
    ['accepte un PDF', pdfFile(), undefined],
    ['accepte un PDF sans type déclaré', pdfFile('a.PDF', ''), undefined],
    ['accepte 20 Mio tout juste', sized(MAX_PDF_BYTES), undefined],
    ['refuse au-delà de 20 Mio', sized(MAX_PDF_BYTES + 1), 'Ce fichier dépasse 20 Mio.'],
    ['refuse un autre nom', pdfFile('a.docx'), 'Choisissez un fichier PDF.'],
    ['refuse un autre type', pdfFile('a.pdf', 'image/png'), 'Choisissez un fichier PDF.'],
    ['refuse un fichier vide', sized(0), 'Ce fichier est vide.'],
  ])('%s', (_rule, file, expected) => {
    const problem = pdfProblem(file);
    if (expected) expect(problem).toContain(expected);
    else expect(problem).toBeUndefined();
  });

  it.each([
    [300, '300 octets'],
    [2048, '2 Kio'],
    [1_500_000, '1,4 Mio'],
  ])('écrit la taille %i', (bytes, text) => {
    expect(formatSize(bytes)).toBe(text);
  });
});

describe('dépôt d’un PDF', () => {
  it('envoie le champ multipart `file` sans imposer de type', async () => {
    const calls = fakeApi({ 'POST /api/v1/x': { id: 'v1' } });
    await expect(uploadPdf('/api/v1/x', pdfFile())).resolves.toEqual({ id: 'v1' });
    const body = calls[0]?.body as FormData;
    expect((body.get('file') as File).name).toBe('memoire.pdf');
  });

  it('rend l’erreur de l’API', async () => {
    fakeApi({ 'POST /api/v1/x': apiFailure(413, 'PAYLOAD_TOO_LARGE', 'Fichier trop lourd.') });
    await expect(uploadPdf('/api/v1/x', pdfFile())).rejects.toMatchObject({
      status: 413,
      code: 'PAYLOAD_TOO_LARGE',
      message: 'Fichier trop lourd.',
    });
  });

  it.each([
    [
      'une réponse illisible',
      () => Promise.resolve(new Response('<html>', { status: 502 })),
      'INTERNAL_ERROR',
    ],
    [
      'un serveur injoignable',
      () => Promise.reject(new TypeError('réseau')),
      'SERVICE_UNAVAILABLE',
    ],
  ])('dit ce qui se passe après %s', async (_case, answer, code) => {
    vi.stubGlobal('fetch', answer);
    await expect(uploadPdf('/api/v1/x', pdfFile())).rejects.toMatchObject({ code });
  });
});
