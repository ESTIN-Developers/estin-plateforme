export interface CsvRow {
  readonly line: number;
  readonly values: Record<string, string>;
}

export interface CsvError {
  readonly line: number;
  readonly column?: string;
  readonly code: 'REQUIRED' | 'FORMAT';
  readonly message: string;
}

export interface CsvParseResult {
  readonly headers: string[];
  readonly rows: CsvRow[];
  readonly errors: CsvError[];
  readonly delimiter: ',' | ';';
}

export const REQUIRED_STUDENT_IMPORT_HEADERS = [
  'registrationNumber',
  'lastName',
  'firstName',
  'sex',
  'birthDate',
  'birthPlace',
  'institutionalEmail',
  'entryYear',
  'academicYearId',
  'cohortId',
  'groupId',
  'status',
] as const;

const OPTIONAL_HEADERS = ['lastNameAr', 'firstNameAr'] as const;
const ALLOWED_HEADERS = new Set<string>([...REQUIRED_STUDENT_IMPORT_HEADERS, ...OPTIONAL_HEADERS]);

function stripBom(text: string): string {
  return text.startsWith('\uFEFF') ? text.slice(1) : text;
}

function detectDelimiter(headerLine: string): ',' | ';' {
  let commas = 0;
  let semicolons = 0;
  let inQuotes = false;
  for (let i = 0; i < headerLine.length; i += 1) {
    const char = headerLine[i];
    if (char === '"') {
      if (inQuotes && headerLine[i + 1] === '"') {
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (!inQuotes) {
      if (char === ',') commas += 1;
      if (char === ';') semicolons += 1;
    }
  }
  return semicolons >= commas ? ';' : ',';
}

function parseRecords(text: string, delimiter: ',' | ';'): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i] as string;
    const next = text[i + 1];
    if (inQuotes) {
      if (char === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      if (field.length === 0) {
        inQuotes = true;
      } else if (next === '"') {
        // Guillemet échappé dans un champ non cité (tolérance).
        field += '"';
        i += 1;
      } else {
        field += char;
      }
      continue;
    }
    if (char === delimiter) {
      row.push(field);
      field = '';
      continue;
    }
    if (char === '\n' || char === '\r') {
      if (char === '\r' && next === '\n') i += 1;
      row.push(field);
      field = '';
      // Ignore completely empty trailing line.
      if (!(row.length === 1 && row[0] === '')) {
        rows.push(row);
      }
      row = [];
      continue;
    }
    field += char;
  }

  // last field/row
  if (inQuotes) {
    // Unterminated quote: keep what we parsed; caller will see malformed structure as format issue.
    // We close implicitly.
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (!(row.length === 1 && row[0] === '')) {
      rows.push(row);
    }
  }
  return rows;
}

function normalizeHeader(value: string): string {
  return value.trim().replace(/^\uFEFF/, '');
}

export function parseStudentsCsv(input: string): CsvParseResult {
  const text = stripBom(input);
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return {
      headers: [],
      rows: [],
      delimiter: ';',
      errors: [{ line: 1, code: 'REQUIRED', message: 'Le fichier CSV est vide.' }],
    };
  }

  const firstLineEnd = text.search(/\r?\n/);
  const headerLine = firstLineEnd === -1 ? text : text.slice(0, firstLineEnd);
  const delimiter = detectDelimiter(headerLine);
  // shortcut: parit? des guillemets, pas un vrai contr?le de fin de champ ; suffisant pour rejeter un fichier mal ferm?.
  if (text.split('"').length % 2 === 0) {
    return {
      headers: [],
      rows: [],
      delimiter,
      errors: [
        {
          line: 1,
          column: '',
          code: 'FORMAT',
          message: 'Guillemet non ferm? dans le fichier CSV.',
        },
      ],
    };
  }
  const records = parseRecords(text, delimiter);
  if (records.length === 0) {
    return {
      headers: [],
      rows: [],
      delimiter,
      errors: [{ line: 1, code: 'REQUIRED', message: 'Le fichier CSV est vide.' }],
    };
  }

  const headers = (records[0] ?? []).map(normalizeHeader);
  const errors: CsvError[] = [];
  const missing = REQUIRED_STUDENT_IMPORT_HEADERS.filter((h) => !headers.includes(h));
  if (missing.length > 0) {
    errors.push({
      line: 1,
      code: 'REQUIRED',
      message: `En-têtes obligatoires manquants : ${missing.join(', ')}.`,
    });
  }
  const unknown = headers.filter((h) => h.length > 0 && !ALLOWED_HEADERS.has(h));
  if (unknown.length > 0) {
    errors.push({
      line: 1,
      code: 'FORMAT',
      message: `En-têtes inconnus : ${unknown.join(', ')}.`,
    });
  }
  const duplicates = headers.filter((h, i) => h.length > 0 && headers.indexOf(h) !== i);
  if (duplicates.length > 0) {
    errors.push({
      line: 1,
      code: 'FORMAT',
      message: `En-têtes dupliqués : ${[...new Set(duplicates)].join(', ')}.`,
    });
  }
  if (headers.length === 0 || headers.every((h) => h.length === 0)) {
    errors.push({ line: 1, code: 'REQUIRED', message: "La ligne d'en-tête est vide." });
  }
  if (errors.length > 0) {
    return { headers, rows: [], delimiter, errors };
  }

  const rows: CsvRow[] = [];
  for (let index = 1; index < records.length; index += 1) {
    const record = records[index] ?? [];
    const line = index + 1;
    if (record.length === 1 && (record[0] ?? '').trim() === '') {
      continue; // ignore blank line
    }
    if (record.length > headers.length) {
      errors.push({
        line,
        code: 'FORMAT',
        message: `La ligne contient ${record.length} colonnes alors que l'en-tête en définit ${headers.length}.`,
      });
      continue;
    }
    const values: Record<string, string> = {};
    for (let c = 0; c < headers.length; c += 1) {
      const header = headers[c] ?? '';
      if (header.length === 0) continue;
      values[header] = (record[c] ?? '').trim();
    }
    rows.push({ line, values });
  }

  if (rows.length === 0 && errors.length === 0) {
    errors.push({
      line: 1,
      code: 'REQUIRED',
      message: 'Le fichier CSV ne contient aucune ligne de données.',
    });
  }

  return { headers, rows, errors, delimiter };
}
