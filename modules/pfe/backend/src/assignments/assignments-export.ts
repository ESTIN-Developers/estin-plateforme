import { EXPORT_CREATOR as CREATOR, xlsxWorkbook } from '../common/xlsx.js';

/**
 * Fichiers de l'état des affectations, tel qu'il est filtré à l'écran (ancien
 * code:apps/api/src/modules/candidature/etat-export.ts : `etatXlsx`, `etatPdf`).
 *
 * L'ancienne version s'appuyait sur exceljs et pdfkit ; le module n'ajoute pas de dépendance : le
 * classeur Excel (Office Open XML, archive ZIP compressée par node:zlib, écrit par le module commun
 * ../common/xlsx.ts) et le PDF (polices standard Helvetica, codage WinAnsi, écrit ici) le sont au
 * plus simple. Les lignes arrivent déjà mises en forme
 * (textes français) ; un nom inconnu du référentiel est un texte vide, l'identifiant reste.
 */

/** Une ligne de l'état, en textes prêts à écrire. */
export interface ExportRow {
  studentName: string;
  studentId: string;
  registrationNumber: string;
  promotionId: string;
  subjectRef: string;
  /** Titre du sujet, sinon « 2 candidatures en attente » ou « Aucun sujet ». */
  subjectTitle: string;
  supervisorName: string;
  supervisorId: string;
  assignedOn: string;
  state: string;
}

const COLUMNS = [
  { header: 'Étudiant', key: 'studentName', width: 28 },
  { header: 'Identifiant', key: 'studentId', width: 12 },
  { header: 'Matricule', key: 'registrationNumber', width: 12 },
  { header: 'Promotion', key: 'promotionId', width: 20 },
  { header: 'Cote', key: 'subjectRef', width: 15 },
  { header: 'Sujet de PFE', key: 'subjectTitle', width: 60 },
  { header: 'Encadrant', key: 'supervisorName', width: 22 },
  { header: 'Encadrant (identifiant)', key: 'supervisorId', width: 14 },
  { header: "Date d'affectation", key: 'assignedOn', width: 18 },
  { header: 'Statut', key: 'state', width: 14 },
] as const satisfies readonly { header: string; key: keyof ExportRow; width: number }[];

// ================================================================== Excel

/** Classeur Excel d'une feuille « Affectations » : en-tête en gras et figé, filtre automatique. */
export function assignmentsXlsx(rows: ExportRow[], title: string): Buffer {
  return xlsxWorkbook(
    {
      name: 'Affectations',
      columns: COLUMNS,
      rows: rows.map((row) => COLUMNS.map((column) => row[column.key])),
      filter: true,
    },
    title,
  );
}

// ================================================================== PDF

/** A4 paysage, en points. */
const PAGE_WIDTH = 842;
const PAGE_HEIGHT = 595;
const MARGIN = 36;
const FONT_SIZE = 9;
const LEADING = 11;
const CELL_PADDING = 8;
const INK = '0.09 0.09 0.09';
const MUTED = '0.31 0.31 0.30';

/** Colonnes du PDF (largeurs en points, 770 au total) ; un texte par cellule, lignes séparées par « \n ». */
const PDF_COLUMNS: { header: string; width: number; text: (row: ExportRow) => string }[] = [
  {
    header: 'Étudiant',
    width: 160,
    text: (row) =>
      [
        row.studentName,
        [row.studentId, row.registrationNumber].filter((part) => part !== '').join(' · '),
      ]
        .filter((line) => line !== '')
        .join('\n'),
  },
  { header: 'Promotion', width: 100, text: (row) => row.promotionId },
  {
    header: 'Sujet de PFE',
    width: 250,
    text: (row) => (row.subjectRef ? `${row.subjectRef}\n${row.subjectTitle}` : row.subjectTitle),
  },
  {
    header: 'Encadrant',
    width: 110,
    text: (row) => [row.supervisorName, row.supervisorId].filter((line) => line !== '').join('\n'),
  },
  { header: 'Affecté le', width: 80, text: (row) => row.assignedOn },
  { header: 'Statut', width: 70, text: (row) => row.state },
];

/** État en PDF : titre, sous-titre (date d'édition et filtres), tableau répété en tête de page, total. */
export function assignmentsPdf(rows: ExportRow[], title: string, subtitle: string): Buffer {
  const pages: string[][] = [];
  let ops: string[] = [];
  /** Distance au haut de la page (le PDF compte depuis le bas). */
  let cursor = MARGIN;
  const bottom = PAGE_HEIGHT - MARGIN;
  const tableWidth = PDF_COLUMNS.reduce((sum, column) => sum + column.width, 0);

  const text = (x: number, top: number, content: string, size: number, bold = false, color = INK) =>
    ops.push(
      `BT ${color} rg /${bold ? 'F2' : 'F1'} ${size} Tf ${num(x)} ${num(PAGE_HEIGHT - top)} Td (${pdfString(content)}) Tj ET`,
    );
  const rule = (top: number, width: number, gray: string) =>
    ops.push(
      `${gray} RG ${num(width)} w ${MARGIN} ${num(PAGE_HEIGHT - top)} m ${num(MARGIN + tableWidth)} ${num(PAGE_HEIGHT - top)} l S`,
    );

  const tableHeader = () => {
    let x = MARGIN;
    const lines = PDF_COLUMNS.map((column) =>
      wrap(column.header, column.width - CELL_PADDING, FONT_SIZE, true),
    );
    const height = Math.max(...lines.map((l) => l.length)) * LEADING;
    PDF_COLUMNS.forEach((column, i) => {
      (lines[i] ?? []).forEach((line, n) =>
        text(x, cursor + FONT_SIZE + n * LEADING, line, FONT_SIZE, true),
      );
      x += column.width;
    });
    cursor += height + 3;
    rule(cursor, 1.5, INK);
    cursor += 6;
  };
  const newPage = () => {
    ops = [];
    pages.push(ops);
    cursor = MARGIN;
    if (pages.length > 1) tableHeader();
  };

  newPage();
  text(MARGIN, cursor + 14, title, 14, true);
  cursor += 20;
  if (subtitle !== '') {
    text(MARGIN, cursor + FONT_SIZE, subtitle, FONT_SIZE, false, MUTED);
    cursor += LEADING;
  }
  cursor += 10;
  tableHeader();

  /** Hauteur du total, sous la dernière ligne. */
  const totalHeight = 2 * LEADING;
  rows.forEach((row, index) => {
    const cells = PDF_COLUMNS.map((column) =>
      wrap(column.text(row), column.width - CELL_PADDING, FONT_SIZE),
    );
    const height = Math.max(...cells.map((lines) => lines.length)) * LEADING + 6;
    // La dernière ligne passe à la page suivante avec le total, plutôt que de laisser le total
    // seul sous un en-tête de tableau répété sans aucune ligne.
    const reserved = index === rows.length - 1 ? totalHeight : 0;
    if (cursor + height + reserved > bottom) newPage();
    let x = MARGIN;
    PDF_COLUMNS.forEach((column, i) => {
      (cells[i] ?? []).forEach((line, n) =>
        text(x, cursor + FONT_SIZE + n * LEADING, line, FONT_SIZE),
      );
      x += column.width;
    });
    cursor += height;
    rule(cursor - 3, 0.5, '0.84 0.84 0.82');
  });

  if (cursor + totalHeight > bottom) newPage();
  cursor += LEADING;
  const count = `${rows.length} ${rows.length > 1 ? 'étudiants' : 'étudiant'}`;
  text(MARGIN, cursor + 8, count, 8, false, MUTED);

  return writePdf(
    pages.map((page) => page.join('\n')),
    title,
  );
}

/** Assemble le fichier : catalogue, pages, polices, informations, table des renvois. */
function writePdf(contents: string[], title: string): Buffer {
  const objects: Buffer[] = [];
  const add = (body: string | Buffer) => {
    objects.push(typeof body === 'string' ? Buffer.from(body, 'latin1') : body);
    return objects.length;
  };
  // 1 catalogue, 2 arbre des pages (rempli ensuite), 3–4 polices, 5 informations.
  add('<< /Type /Catalog /Pages 2 0 R >>');
  add('');
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  add(`<< /Title (${pdfString(title)}) /Producer (${pdfString(CREATOR)}) >>`);
  const kids: number[] = [];
  for (const content of contents) {
    const stream = Buffer.from(content, 'latin1');
    const contentId = add(
      Buffer.concat([
        Buffer.from(`<< /Length ${stream.length} >>\nstream\n`, 'latin1'),
        stream,
        Buffer.from('\nendstream', 'latin1'),
      ]),
    );
    kids.push(
      add(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] ` +
          `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`,
      ),
    );
  }
  objects[1] = Buffer.from(
    `<< /Type /Pages /Kids [${kids.map((id) => `${id} 0 R`).join(' ')}] /Count ${kids.length} >>`,
    'latin1',
  );

  const parts: Buffer[] = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'latin1')];
  let length = parts[0]?.length ?? 0;
  const offsets: number[] = [];
  objects.forEach((body, index) => {
    offsets.push(length);
    const object = Buffer.concat([
      Buffer.from(`${index + 1} 0 obj\n`, 'latin1'),
      body,
      Buffer.from('\nendobj\n', 'latin1'),
    ]);
    parts.push(object);
    length += object.length;
  });
  const xref =
    `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` +
    offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('') +
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 5 0 R >>\n` +
    `startxref\n${length}\n%%EOF\n`;
  parts.push(Buffer.from(xref, 'latin1'));
  return Buffer.concat(parts);
}

const num = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(2));

/**
 * Caractères Unicode hors Latin-1 que le codage WinAnsi (police standard) sait écrire, avec leur
 * octet ; tout autre caractère devient « ? ».
 */
const WIN_ANSI_EXTRA: Record<number, number> = {
  0x20ac: 0x80,
  0x201a: 0x82,
  0x0192: 0x83,
  0x201e: 0x84,
  0x2026: 0x85,
  0x2020: 0x86,
  0x2021: 0x87,
  0x02c6: 0x88,
  0x2030: 0x89,
  0x0160: 0x8a,
  0x2039: 0x8b,
  0x0152: 0x8c,
  0x017d: 0x8e,
  0x2018: 0x91,
  0x2019: 0x92,
  0x201c: 0x93,
  0x201d: 0x94,
  0x2022: 0x95,
  0x2013: 0x96,
  0x2014: 0x97,
  0x02dc: 0x98,
  0x2122: 0x99,
  0x0161: 0x9a,
  0x203a: 0x9b,
  0x0153: 0x9c,
  0x017e: 0x9e,
  0x0178: 0x9f,
  // Espaces des dates et nombres en français (Intl) : espace insécable.
  0x202f: 0xa0,
  0x2009: 0x20,
};

/** Texte → octets WinAnsi (un caractère par octet, « ? » s'il n'existe pas). */
function winAnsi(text: string): number[] {
  const bytes: number[] = [];
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0x3f;
    if (code === 0x09) bytes.push(0x20);
    else if ((code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff)) bytes.push(code);
    else bytes.push(WIN_ANSI_EXTRA[code] ?? 0x3f);
  }
  return bytes;
}

/** Chaîne littérale PDF (sans les parenthèses) : WinAnsi, « ( », « ) » et « \ » échappés. */
function pdfString(text: string): string {
  return String.fromCharCode(...winAnsi(text.replace(/[\r\n]+/g, ' '))).replace(/[()\\]/g, '\\$&');
}

/** Chasses d'Helvetica (millièmes de corps) pour les octets 32 à 255 du codage WinAnsi. */
const HELVETICA_WIDTHS: number[] = [
  // 32–63 : espace, ponctuation, chiffres
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556,
  556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  // 64–95 : @, capitales, crochets
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722,
  667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  // 96–127 : minuscules
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333,
  500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584, 350,
  // 128–159 : signes propres à WinAnsi (€, guillemets, tirets…)
  556, 350, 222, 556, 333, 1000, 556, 556, 333, 1000, 667, 333, 1000, 350, 611, 350, 350, 222, 222,
  333, 333, 350, 556, 1000, 333, 1000, 500, 333, 944, 350, 500, 667,
  // 160–191 : Latin-1, signes
  278, 333, 556, 556, 556, 556, 260, 556, 333, 737, 370, 556, 584, 333, 737, 333, 400, 584, 333,
  333, 333, 556, 537, 278, 333, 333, 365, 556, 834, 834, 834, 611,
  // 192–223 : capitales accentuées
  667, 667, 667, 667, 667, 667, 1000, 722, 667, 667, 667, 667, 278, 278, 278, 278, 722, 722, 778,
  778, 778, 778, 778, 584, 778, 722, 722, 722, 722, 667, 667, 611,
  // 224–255 : minuscules accentuées
  556, 556, 556, 556, 556, 556, 889, 500, 556, 556, 556, 556, 278, 278, 278, 278, 556, 556, 556,
  556, 556, 556, 556, 584, 611, 556, 556, 556, 556, 500, 556, 500,
];

/** Largeur d'un texte, en points ; le gras est estimé un dixième plus large. */
function textWidth(text: string, size: number, bold = false): number {
  const units = winAnsi(text).reduce((sum, byte) => sum + (HELVETICA_WIDTHS[byte - 32] ?? 556), 0);
  return ((bold ? units * 1.1 : units) * size) / 1000;
}

/** Lignes d'au plus `width` points : coupe aux espaces, et dans un mot trop long ; « \n » force une ligne. */
function wrap(text: string, width: number, size: number, bold = false): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(/\s+/).filter((w) => w !== '')) {
      const candidate = line === '' ? word : `${line} ${word}`;
      if (textWidth(candidate, size, bold) <= width) {
        line = candidate;
        continue;
      }
      if (line !== '') lines.push(line);
      let rest = word;
      while (textWidth(rest, size, bold) > width) {
        let cut = rest.length - 1;
        while (cut > 1 && textWidth(rest.slice(0, cut), size, bold) > width) cut -= 1;
        lines.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
      line = rest;
    }
    lines.push(line);
  }
  return lines.filter((line, i) => line !== '' || i === 0);
}
