import { ApiClientError } from '@estin/shell-ui';
import type { DocumentType, DocumentVersion } from './types';

function isErrorShape(body: unknown): body is {
  code: string;
  message: string;
  detail?: Record<string, unknown> | null;
} {
  return (
    typeof body === 'object' &&
    body !== null &&
    typeof (body as { code?: unknown }).code === 'string' &&
    typeof (body as { message?: unknown }).message === 'string'
  );
}

/**
 * Envoie un fichier PDF en `multipart/form-data` sans forcer `Content-Type: application/json`
 * (le navigateur génère automatiquement la frontière multipart).
 */
export async function uploadDossierPdf(
  assignmentId: string,
  type: DocumentType,
  file: File,
): Promise<DocumentVersion> {
  const formData = new FormData();
  formData.set('type', type);
  formData.set('file', file);

  let response: Response;
  try {
    response = await fetch(
      `/api/v1/pfe-iris/dossiers/${encodeURIComponent(assignmentId)}/documents`,
      {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: formData,
      },
    );
  } catch {
    throw new ApiClientError(0, {
      code: 'SERVICE_UNAVAILABLE',
      message: 'Le serveur est injoignable. Vérifiez votre connexion et réessayez.',
      detail: null,
    });
  }

  const body: unknown = await response.json().catch(() => undefined);
  if (!response.ok) {
    throw new ApiClientError(
      response.status,
      isErrorShape(body)
        ? { code: body.code, message: body.message, detail: body.detail ?? null }
        : { code: 'INTERNAL_ERROR', message: 'Réponse inattendue du serveur.', detail: null },
    );
  }
  return body as DocumentVersion;
}
