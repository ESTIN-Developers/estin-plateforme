/**
 * Export CSV lisible par Excel (repris de l'ancien `exporterCsv` du journal,
 * code:apps/api/src/core/journal/journal.service.ts) : UTF-8 avec BOM, séparateur « ; », lignes
 * CRLF, chaque cellule entre guillemets (guillemets doublés).
 *
 * En plus de l'ancien : une cellule qui commencerait une formule (`=`, `+`, `-`, `@`, tabulation,
 * retour chariot) est précédée d'une apostrophe, pour qu'un tableur ne l'exécute pas (injection de
 * formule : motifs et textes saisis par les utilisateurs).
 */

const FORMULA_START = /^[=+\-@\t\r]/;

function csvCell(value: string): string {
  const safe = FORMULA_START.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** Contenu du fichier : BOM, en-tête, puis une ligne par élément de `rows`. */
export function toCsv(header: string[], rows: string[][]): string {
  return '\uFEFF' + [header, ...rows].map((row) => row.map(csvCell).join(';')).join('\r\n');
}
