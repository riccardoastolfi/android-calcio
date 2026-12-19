/**
 * Small RFC 4180-style CSV parser used by the dataset import pipeline.
 * It supports quoted fields, escaped quotes, newlines inside quotes,
 * comma/semicolon/tab delimiters and an optional UTF-8 BOM.
 */

export class CsvParseError extends Error {
  readonly line: number;

  constructor(message: string, line: number) {
    super(`${message} (line ${line})`);
    this.name = "CsvParseError";
    this.line = line;
  }
}

export interface CsvParseOptions {
  /** Force a delimiter. When omitted the delimiter is detected from the header line. */
  delimiter?: string;
}

export interface CsvTable {
  header: string[];
  rows: string[][];
  delimiter: string;
}

const CANDIDATE_DELIMITERS = [",", ";", "\t"] as const;

function countOutsideQuotes(line: string, delimiter: string): number {
  let count = 0;
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (!inQuotes && char === delimiter) {
      count += 1;
    }
  }
  return count;
}

export function detectCsvDelimiter(text: string): string {
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const firstLine = source.split(/\r?\n/).find((line) => line.trim().length > 0) ?? "";
  let best: string = ",";
  let bestCount = 0;
  for (const candidate of CANDIDATE_DELIMITERS) {
    const count = countOutsideQuotes(firstLine, candidate);
    if (count > bestCount) {
      best = candidate;
      bestCount = count;
    }
  }
  return best;
}

/** Parse CSV text into raw rows. Empty lines are removed. */
export function parseCsvRows(text: string, delimiter: string): string[][] {
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let fieldStarted = false;
  let inQuotes = false;
  let line = 1;
  let quoteStartLine = 1;

  const endRow = (): void => {
    row.push(field);
    rows.push(row);
    row = [];
    field = "";
    fieldStarted = false;
  };

  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];

    if (inQuotes) {
      if (char === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        if (char === "\n") line += 1;
        field += char;
      }
      continue;
    }

    if (char === '"' && !fieldStarted) {
      inQuotes = true;
      fieldStarted = true;
      quoteStartLine = line;
    } else if (char === delimiter) {
      row.push(field);
      field = "";
      fieldStarted = false;
    } else if (char === "\n") {
      endRow();
      line += 1;
    } else if (char === "\r") {
      if (source[i + 1] === "\n") i += 1;
      endRow();
      line += 1;
    } else {
      field += char;
      fieldStarted = true;
    }
  }

  if (inQuotes) {
    throw new CsvParseError("Unclosed quoted field", quoteStartLine);
  }
  if (field.length > 0 || row.length > 0) {
    endRow();
  }

  return rows.filter((entry) => !(entry.length === 1 && entry[0].trim() === ""));
}

/** Parse CSV text with a header row. Header names are trimmed. */
export function parseCsv(text: string, options: CsvParseOptions = {}): CsvTable {
  const delimiter = options.delimiter ?? detectCsvDelimiter(text);
  const rows = parseCsvRows(text, delimiter);
  if (rows.length === 0) {
    throw new CsvParseError("CSV is empty: a header row is required", 1);
  }
  const header = rows[0].map((name) => name.trim());
  return { header, rows: rows.slice(1), delimiter };
}

function escapeCsvField(value: string, delimiter: string): string {
  if (
    value.includes(delimiter) ||
    value.includes('"') ||
    value.includes("\n") ||
    value.includes("\r") ||
    /^\s|\s$/.test(value)
  ) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/** Format rows as CSV. The first row is treated as the header. */
export function formatCsv(rows: readonly (readonly string[])[], delimiter = ","): string {
  return rows
    .map((row) => row.map((cell) => escapeCsvField(cell, delimiter)).join(delimiter))
    .join("\n");
}
