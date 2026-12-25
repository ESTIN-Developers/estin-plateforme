import { ApiClientError } from '@estin/shell-ui';
import { countOf } from './format';

export const MAX_PDF_BYTES = 20 * 1024 * 1024;

/** Version déposée d'un PDF, telle que la décrit le contrat (pièce ou rapport). */
export interface PdfVersion {
  id: string;
  version: number;
  fileName: string;
  size: number;
  sha256: string;
  uploadedBy: string;
  createdAt: string;
}

/** Ce qui ferait refuser le fichier par l'API, pour le dire sans l'envoyer. */
export function pdfProblem(file: File): string | undefined {
  // Un navigateur laisse le type vide quand il ne le connaît pas : le nom compte alors seul.
  const named = /\.pdf$/i.test(file.name);
  if (!named || (file.type !== '' && file.type !== 'application/pdf')) {
    return 'Choisissez un fichier PDF.';
  }
  if (file.size === 0) return 'Ce fichier est vide. Choisissez un autre fichier.';
  if (file.size > MAX_PDF_BYTES) return 'Ce fichier dépasse 20 Mio. Réduisez-le puis recommencez.';
  return undefined;
}

const decimal = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });

/** « 1,4 Mio », en unités binaires comme la limite de dépôt. */
export function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${decimal.format(bytes / 1024 / 1024)} Mio`;
  if (bytes >= 1024) return `${decimal.format(bytes / 1024)} Kio`;
  return countOf(bytes, 'octet');
}

type ErrorBody = ConstructorParameters<typeof ApiClientError>[1];

const isErrorBody = (body: unknown): body is ErrorBody =>
  typeof body === 'object' && body !== null && 'code' in body && 'message' in body;

/**
 * Dépose `file` dans le champ multipart `file`. `apiSend` ne convient pas : il impose le type JSON,
 * alors que le navigateur doit écrire lui-même celui du multipart et sa frontière. Les erreurs ont
 * la même forme que les siennes.
 */
export async function uploadPdf<T>(path: string, file: File): Promise<T> {
  const body = new FormData();
  body.append('file', file);
  let response: Response;
  try {
    response = await fetch(path, { method: 'POST', body, headers: { Accept: 'application/json' } });
  } catch {
    throw new ApiClientError(0, {
      code: 'SERVICE_UNAVAILABLE',
      message: 'Le serveur est injoignable. Vérifiez votre connexion et réessayez.',
      detail: null,
    });
  }
  const answer: unknown = await response.json().catch(() => undefined);
  if (!response.ok) {
    throw new ApiClientError(
      response.status,
      isErrorBody(answer)
        ? answer
        : { code: 'INTERNAL_ERROR', message: 'Réponse inattendue du serveur.', detail: null },
    );
  }
  return answer as T;
}
