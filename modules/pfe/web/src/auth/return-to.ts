/** Page ouverte après la connexion quand aucune autre n'est demandée. */
export const DEFAULT_RETURN_TO = '/pfe';

const PROBE_ORIGIN = 'http://pfe.invalid';

const isControl = (character: string) => {
  const code = character.charCodeAt(0);
  return code < 0x20 || code === 0x7f;
};

/**
 * Page où revenir après la connexion (`?returnTo=`), seulement si c'est une page de l'application
 * (`/pfe…`) : jamais une autre origine (`//site`, `https://…`, `/\site`), ni un chemin hors du module.
 * Renvoie le chemin normalisé, ou `null` s'il est refusé.
 */
export function safeReturnTo(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 2048) return null;
  if (!/^\/pfe(?:[/?#]|$)/.test(value)) return null;
  // Barres obliques inverses, espaces et caractères de contrôle : interprétés différemment selon les
  // navigateurs, jamais présents dans une adresse produite par l'application.
  if (/[\\\s]/.test(value) || [...value].some(isControl)) return null;
  let url: URL;
  try {
    url = new URL(value, PROBE_ORIGIN);
  } catch {
    return null;
  }
  if (url.origin !== PROBE_ORIGIN || !/^\/pfe(?:\/|$)/.test(url.pathname)) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}
