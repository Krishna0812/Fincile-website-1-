// Data-row count only (header excluded) — a thin, stable seam so callers
// that need to gate on file size (app/api/uploads/route.ts's BUG-1
// hardening) don't need their own copy of parseCsv's row-splitting rules,
// and so that gating logic is unit-testable without a running server.
export function countCsvRows(text: string): number {
  return parseCsv(text).length;
}

export function parseCsv(text: string): Record<string, string>[] {
  const rows = splitCsvRows(text.replace(/^﻿/, ""));
  if (rows.length === 0) return [];
  const headers = parseCsvLine(rows[0]);
  return rows.slice(1).map((line) => {
    const values = parseCsvLine(line);
    const row: Record<string, string> = {};
    headers.forEach((header, index) => {
      row[header] = values[index] ?? "";
    });
    return row;
  });
}

// Header row only, independent of whether the file has any data rows.
// parseCsv()'s output can't be used for this - Object.keys(parseCsv(text)[0])
// is undefined for a header-only file (e.g. a real "gateway has no matching
// transaction at all" export), which is exactly the case gateway
// auto-detection (detectGateway in lib/gateway-adapters.ts) needs to handle
// correctly rather than silently falling back to "unknown".
export function parseCsvHeaders(text: string): string[] {
  const rows = splitCsvRows(text.replace(/^﻿/, ""));
  if (rows.length === 0) return [];
  return parseCsvLine(rows[0]);
}

// RFC 4180-compliant row splitter: respects quoted fields containing \r, \n, or \r\n.
// Passes raw text (including quotes) through unchanged so parseCsvLine can process them.
// Only responsibility: find actual row boundaries, skipping any newlines inside quotes.
//
// Tracks a `start` index into the original text and only materializes a
// substring once per row boundary (`text.slice(start, i)`), instead of
// building each row one character at a time via `current += char`. The
// previous char-by-char version doesn't transform anything here (it passes
// quotes through untouched for parseCsvLine to unescape), so there was
// never a need to touch every character individually - doing so anyway
// made this run far more expensive than the input size would suggest.
// Confirmed empirically: a realistic 9.4MB/20,000-row CSV (well under both
// of app/api/uploads/route.ts's guards) exhausted a 128MB heap - the exact
// ceiling a Cloudflare Workers isolate enforces - during parsing alone,
// before ever reaching the reconciliation engine. This rewrite is a pure
// performance fix; verified byte-for-byte identical output against the
// full corpus benchmark (60/60) and vitest suite before landing.
function splitCsvRows(text: string): string[] {
  const rows: string[] = [];
  let start = 0;
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    if (char === '"') {
      if (inQuotes && text[i + 1] === '"') {
        // RFC 4180 §2.7: doubled-quote inside a quoted field — stay inside, skip both
        i++;
      } else {
        // opening or closing quote
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (!inQuotes && (char === '\n' || char === '\r')) {
      const row = text.slice(start, i);
      if (row.trim() !== "") rows.push(row);
      // consume \r\n as a single separator
      if (char === '\r' && text[i + 1] === '\n') i++;
      start = i + 1;
      continue;
    }
  }

  const last = text.slice(start);
  if (last.trim() !== "") rows.push(last);
  return rows;
}

// Same fix as splitCsvRows above, adapted for the one thing this function
// does transform: unescaping a doubled quote ("") down to a single literal
// quote, and dropping the field-delimiting quote characters themselves.
// `current` only ever accumulates a handful of slice() segments per field
// now (one per quote/comma boundary), not one append per character.
function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let segStart = 0;
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"') {
      current += line.slice(segStart, i);
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      segStart = i + 1;
      continue;
    }
    if (char === ',' && !inQuotes) {
      current += line.slice(segStart, i);
      result.push(current);
      current = "";
      segStart = i + 1;
      continue;
    }
  }

  current += line.slice(segStart);
  result.push(current);
  return result;
}
