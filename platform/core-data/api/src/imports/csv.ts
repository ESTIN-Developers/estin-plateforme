export type CsvDelimiter = ';' | ',';

export interface CsvError {
  readonly line: number;
  readonly column: string;
  readonly code: string;
  readonly message: string;
}

export interface CsvRow {
  readonly line: number;
  readonly values: Readonly<Record<string, string>>;
}

export interface CsvParseOptions {
  readonly requiredHeaders?: readonly string[];
  readonly allowedHeaders?: readonly string[];
}

export interface CsvParseResult {
  readonly delimiter: CsvDelimiter;
  readonly headers: readonly string[];
  readonly rows: readonly CsvRow[];
  readonly errors: readonly CsvError[];
}

interface RawRow {
  readonly line: number;
  readonly fields: readonly string[];
  readonly content: boolean;
}

function stripBom(input: string): string {
  return input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
}

function detectDelimiter(input: string): CsvDelimiter {
  let inQuotes = false;
  let semicolons = 0;
  let commas = 0;
  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];
    if (char === '"') {
      if (inQuotes && input[index + 1] === '"') {
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (inQuotes) {
      continue;
    }
    if (char === ';') {
      semicolons += 1;
      continue;
    }
    if (char === ',') {
      commas += 1;
      continue;
    }
    if (char === '\n' || char === '\r') {
      break;
    }
  }
  return semicolons >= commas ? ';' : ',';
}

function splitRows(input: string, delimiter: CsvDelimiter): { rows: RawRow[]; errors: CsvError[] } {
  const rows: RawRow[] = [];
  const errors: CsvError[] = [];
  let fields: string[] = [];
  let field = '';
  let inQuotes = false;
  let rowLine = 1;
  let line = 1;
  let rowContent = false;

  const pushField = (): void => {
    fields.push(field);
    field = '';
  };

  const pushRow = (): void => {
    pushField();
    if (rowContent || fields.length > 1 || fields[0] !== '') {
      rows.push({ line: rowLine, fields, content: rowContent });
    }
    fields = [];
    rowContent = false;
  };

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];
    if (inQuotes) {
      if (char === '"') {
        if (input[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
        continue;
      }
      if (char === '\r') {
        if (input[index + 1] === '\n') {
          index += 1;
        }
        field += '\n';
        line += 1;
        continue;
      }
      if (char === '\n') {
        field += '\n';
        line += 1;
        continue;
      }
      field += char;
      continue;
    }

    if (char === '"') {
      if (field.length === 0) {
        inQuotes = true;
        rowContent = true;
      } else {
        field += char;
        rowContent = true;
      }
      continue;
    }

    if (char === delimiter) {
      pushField();
      rowContent = true;
      continue;
    }

    if (char === '\r' || char === '\n') {
      if (char === '\r' && input[index + 1] === '\n') {
        index += 1;
      }
      pushRow();
      line += 1;
      rowLine = line;
      continue;
    }

    field += char;
    rowContent = true;
  }

  if (inQuotes) {
    errors.push({
      line: rowLine,
      column: '',
      code: 'CSV_INVALID',
      message: 'Un guillemet n’est pas fermé.',
    });
  } else {
    pushRow();
  }

  return { rows, errors };
}

function normalizeHeaders(row: RawRow): string[] {
  return row.fields.map((header) => header.trim());
}

export function parseCsv(input: string, options: CsvParseOptions = {}): CsvParseResult {
  const normalized = stripBom(input).replace(/^\uFEFF/, '');
  const delimiter = detectDelimiter(normalized);
  const { rows: rawRows, errors } = splitRows(normalized, delimiter);
  const headerRow = rawRows[0];

  if (headerRow === undefined) {
    return {
      delimiter,
      headers: [],
      rows: [],
      errors: [{ line: 1, column: '', code: 'FILE_EMPTY', message: 'Le fichier est vide.' }],
    };
  }

  const headers = normalizeHeaders(headerRow);
  const allowed = options.allowedHeaders;
  if (allowed !== undefined) {
    const unexpected = headers.filter(
      (header) => header !== '' && !allowed.includes(header),
    );
    for (const header of unexpected) {
      errors.push({
        line: headerRow.line,
        column: header,
        code: 'HEADER_NOT_ALLOWED',
        message: `La colonne « ${header} » n’est pas autorisée.`,
      });
    }
  }

  const required = options.requiredHeaders ?? [];
  for (const header of required) {
    if (!headers.includes(header)) {
      errors.push({
        line: headerRow.line,
        column: header,
        code: 'HEADER_MISSING',
        message: `La colonne « ${header} » est obligatoire.`,
      });
    }
  }

  if (errors.length > 0) {
    return { delimiter, headers, rows: [], errors };
  }

  const parsedRows: CsvRow[] = [];
  for (const rawRow of rawRows.slice(1)) {
    if (!rawRow.content && rawRow.fields.every((value) => value.trim() === '')) {
      continue;
    }
    if (rawRow.fields.length < headers.length) {
      errors.push({
        line: rawRow.line,
        column: '',
        code: 'INCOMPLETE_ROW',
        message: 'La ligne contient moins de valeurs que l’en-tête.',
      });
      continue;
    }
    if (rawRow.fields.length > headers.length) {
      errors.push({
        line: rawRow.line,
        column: '',
        code: 'TOO_MANY_COLUMNS',
        message: 'La ligne contient plus de valeurs que l’en-tête.',
      });
      continue;
    }
    const values: Record<string, string> = {};
    for (const [index, header] of headers.entries()) {
      values[header] = rawRow.fields[index] ?? '';
    }
    parsedRows.push({ line: rawRow.line, values });
  }

  return { delimiter, headers, rows: parsedRows, errors };
}
