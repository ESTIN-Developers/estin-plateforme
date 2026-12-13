/**
 * Chemin de retour après connexion, limité à un chemin interne à la coque :
 * refuse les adresses absolues, `//hote`, `/\hote` et les caractères de contrôle (redirection ouverte).
 */
export function safeReturnTo(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 2_000) {
    return fallback;
  }
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) {
    return fallback;
  }
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f\\]/.test(raw)) {
    return fallback;
  }
  try {
    const parsed = new URL(raw, 'http://interne.invalid');
    if (parsed.origin !== 'http://interne.invalid') {
      return fallback;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}
