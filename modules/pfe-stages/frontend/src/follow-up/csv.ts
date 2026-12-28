// Fichier CSV tel qu'un tableur réglé en français le lit : UTF-8 avec BOM (sinon les accents sont
// perdus), « ; » entre les champs (la virgule est décimale), CRLF entre les lignes.

const BOM = '\uFEFF';

/** Un tableur lit comme une formule une cellule qui commence ainsi (injection CSV). */
const FORMULA_START = /^[=+\-@\t\r]/;

function cell(value: string) {
  const safe = FORMULA_START.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

/** Les lignes, en-tête compris, en un document CSV. */
export const toCsv = (rows: readonly (readonly string[])[]) =>
  BOM + rows.map((row) => `${row.map(cell).join(';')}\r\n`).join('');

export function downloadCsv(fileName: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}
