/**
 * Minimal CSV parser for the listings import (no dependencies).
 * Supports quoted fields, escaped quotes (""), and CRLF. First row = header.
 */

export function parseCsv(text: string): Record<string, string>[] {
  const rows = parseRows(text.replace(/^\uFEFF/, ''));
  if (rows.length === 0) return [];
  const header = rows[0]!.map((h) => h.trim());
  return rows.slice(1).map((cells) => {
    const row: Record<string, string> = {};
    header.forEach((name, i) => {
      row[name] = cells[i] ?? '';
    });
    return row;
  });
}

function parseRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let i = 0;

  while (i < text.length) {
    const char = text[i]!;
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      field += char;
      i++;
      continue;
    }
    if (char === '"') {
      inQuotes = true;
      i++;
      continue;
    }
    if (char === ',') {
      row.push(field);
      field = '';
      i++;
      continue;
    }
    if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      rows.push(row);
      row = [];
      i++;
      continue;
    }
    field += char;
    i++;
  }
  // last row without trailing newline
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

/**
 * Convert a parsed CSV row (all string values) into a JSON-shaped object
 * ready for the zod schema (numbers as numbers, empty strings → null).
 */
export function csvRowToListing(row: Record<string, string>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [rawKey, raw] of Object.entries(row)) {
    // CSV headers are snake_case; the API schema is camelCase.
    const key = rawKey.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
    const value = raw.trim();
    if (value === '') {
      out[key] = null;
      continue;
    }
    if (key === 'price' || key === 'bedrooms' || key === 'sizeSqft') {
      const num = Number(value.replace(/,/g, ''));
      out[key] = Number.isFinite(num) ? num : value;
      continue;
    }
    out[key] = value;
  }
  // required-with-default fields must not be null
  if (out['currency'] === null) out['currency'] = 'AED';
  if (out['status'] === null) out['status'] = 'active';
  return out;
}
