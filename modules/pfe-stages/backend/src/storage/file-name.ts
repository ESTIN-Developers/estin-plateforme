const DEFAULT_NAME = 'document.pdf';
/** En points de code, comme les compte la contrainte de la base. */
const MAX_LENGTH = 255;

/**
 * Nom envoyé par le client, réduit à ce qu'on peut enregistrer et afficher : sans chemin ni
 * caractère de contrôle, 255 caractères au plus (l'extension est gardée s'il faut couper).
 */
export function cleanFileName(name: string): string {
  const base = name.slice(Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')) + 1);
  const printable = base.replace(/[\p{Cc}\p{Cs}\u2028\u2029\uFFFD]/gu, '').trim();
  if (['', '.', '..'].includes(printable)) return DEFAULT_NAME;
  const characters = [...printable];
  if (characters.length <= MAX_LENGTH) return printable;
  const extension = /\.[^.]{1,9}$/u.exec(printable)?.[0] ?? '';
  return characters.slice(0, MAX_LENGTH - [...extension].length).join('') + extension;
}

/** `Content-Disposition` (RFC 6266) : le nom exact en UTF-8, et un repli ASCII sans accents. */
export function attachmentDisposition(name: string): string {
  const ascii = name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\x20-\x7e]|["\\]/g, '_');
  const encoded = encodeURIComponent(name).replace(
    /['()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}
