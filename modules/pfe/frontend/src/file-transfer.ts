import { ApiClientError, apiRequest, redirectIfSessionExpired } from './ui';

/**
 * Dépôts et téléchargements de fichiers, que `apiGet`/`apiSend` ne couvrent pas : `apiSend`
 * sérialise le corps en JSON et `apiRequest` lit toujours la réponse comme du JSON.
 *
 * - Dépôt (`multipart/form-data`) : le formulaire est encodé ici (`new Response(form)` donne le
 *   corps et l'en-tête `Content-Type` avec sa frontière), puis envoyé par `apiRequest` du kit
 *   (`./ui`), qui garde ses conventions (chemin `/api/…`, `Accept`, erreurs en `ApiClientError`).
 * - Téléchargement (PDF, Excel, CSV) : `fetch` local, avec les mêmes conventions que le client du
 *   kit (chemin relatif `/api/…`, même origine, erreurs au format commun en `ApiClientError`).
 *
 * Comme pour tout appel `/api/v1/…`, le jeton d'accès est ajouté par l'application web qui relaie
 * l'appel vers l'API : les pages n'ont pas à le gérer.
 */

/** Envoie un formulaire multipart par le client du kit. */
export async function sendMultipart<T>(path: string, form: FormData): Promise<T> {
  const encoded = new Response(form);
  const contentType = encoded.headers.get('Content-Type') ?? 'multipart/form-data';
  return apiRequest<T>(path, {
    method: 'POST',
    body: await encoded.blob(),
    headers: { 'Content-Type': contentType },
  });
}

export interface DownloadedFile {
  blob: Blob;
  /** Nom donné par le serveur (`Content-Disposition`), `null` s'il n'en donne pas. */
  fileName: string | null;
}

const UNREACHABLE = {
  code: 'SERVICE_UNAVAILABLE',
  message: 'Le serveur est injoignable. Vérifiez votre connexion et réessayez.',
  detail: null,
};

const UNEXPECTED = {
  code: 'INTERNAL_ERROR',
  message: 'Réponse inattendue du serveur.',
  detail: null,
};

function isErrorBody(value: unknown): value is { code: string; message: string; detail?: null } {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { code?: unknown }).code === 'string' &&
    typeof (value as { message?: unknown }).message === 'string'
  );
}

/** Lit un fichier de l'API ; toute erreur devient une `ApiClientError`, comme dans `apiRequest`. */
export async function fetchFile(path: string): Promise<DownloadedFile> {
  if (!path.startsWith('/api/')) {
    throw new Error(`Chemin d'API attendu (/api/v1/…), reçu\u00a0: ${path}`);
  }
  let response: Response;
  try {
    response = await fetch(path);
  } catch {
    throw new ApiClientError(0, UNREACHABLE);
  }
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => undefined);
    const error = new ApiClientError(response.status, isErrorBody(body) ? body : UNEXPECTED);
    redirectIfSessionExpired(error);
    throw error;
  }
  return {
    blob: await response.blob(),
    fileName: fileNameOf(response.headers.get('Content-Disposition')),
  };
}

/** Nom du fichier d'un en-tête `Content-Disposition` : `filename*` (UTF-8) d'abord, puis `filename`. */
export function fileNameOf(disposition: string | null): string | null {
  if (!disposition) return null;
  const extended = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(disposition)?.[1];
  if (extended) {
    try {
      return decodeURIComponent(extended.trim());
    } catch {
      // Nom étendu mal encodé : on se rabat sur le nom simple.
    }
  }
  return /filename\s*=\s*"?([^";]+)"?/i.exec(disposition)?.[1]?.trim() ?? null;
}

/** Fait enregistrer le fichier par le navigateur. */
export function saveFile(file: DownloadedFile, fallbackName: string): void {
  const url = URL.createObjectURL(file.blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.fileName ?? fallbackName;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  // Laisse au navigateur le temps de lancer l'enregistrement avant de libérer le fichier.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Télécharge un fichier de l'API et le fait enregistrer. */
export async function downloadFile(path: string, fallbackName: string): Promise<void> {
  saveFile(await fetchFile(path), fallbackName);
}
