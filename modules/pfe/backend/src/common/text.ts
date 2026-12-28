/**
 * Textes (repris de code:apps/api/src/common/utils/texte.ts et de l'ancien `liste` des messages).
 */

/**
 * Minuscules sans accents, espaces réduits : « Détection » et « detection » se retrouvent.
 * Même forme que la colonne `sujets.recherche` du jeu de démonstration (prisma/seed-data.ts).
 */
export const normalizeText = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/** « 1 sujet », « 3 sujets ». */
export const plural = (count: number, singular: string, pluralForm = `${singular}s`): string =>
  `${count} ${count > 1 ? pluralForm : singular}`;

/** Taille lisible d'un fichier : « 1,5 Mo » dès 1 Mo, sinon « 300 Ko » (1 Ko au moins). */
export const readableSize = (bytes: number): string => {
  const megabytes = bytes / (1024 * 1024);
  if (megabytes >= 1) {
    return `${megabytes.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} Ko`;
};

/** Énumération en français : « a », « a et b », « a, b et c ». */
export const frenchList = (items: string[]): string =>
  items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} et ${items.at(-1)}`;

/**
 * Texte cherché tel quel dans un `LIKE` / `ILIKE` (filtre `contains` de Prisma, qui n'échappe pas
 * les jokers) : `%`, `_` et la barre oblique inverse (caractère d'échappement par défaut de
 * PostgreSQL) sont précédés d'une barre oblique inverse.
 */
export const escapeLike = (text: string): string => text.replace(/[\\%_]/g, '\\$&');
