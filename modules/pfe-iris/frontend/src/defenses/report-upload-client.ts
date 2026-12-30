import { ApiClientError } from '@estin/shell-ui';
import type { DefenseReportVersion } from './types';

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

export async function uploadDefenseReportPdf(
  defenseId: string,
  file: File,
): Promise<DefenseReportVersion> {
  const formData = new FormData();
  formData.set('file', file);

  let response: Response;
  try {
    response = await fetch(`/api/v1/pfe-iris/defenses/${encodeURIComponent(defenseId)}/reports`, {
      method: 'POST',
      headers: { Accept: 'application/json' },
      body: formData,
    });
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
  return body as DefenseReportVersion;
}
