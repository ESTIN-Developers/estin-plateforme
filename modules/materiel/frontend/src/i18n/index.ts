import { fr } from './fr';

/** Textes de l'interface. Ajouter une langue : un fichier de même forme, inscrit dans `catalogues`. */
export type Messages = typeof fr;

const catalogues = { fr } satisfies Record<string, Messages>;
export type Locale = keyof typeof catalogues;

export const LOCALE: Locale = 'fr';
export const m: Messages = catalogues[LOCALE];

/** Remplace `{nom}` par sa valeur : `fill(m.stock.available, { count: 3 })`. */
export const fill = (text: string, values: Record<string, string | number>): string =>
  text.replace(/\{(\w+)\}/g, (whole, name: string) => String(values[name] ?? whole));
