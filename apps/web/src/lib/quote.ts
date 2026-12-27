import type { PriceLine, QuoteResult } from './pricing';

export type OkQuote = Extract<QuoteResult, { status: 'ok' }>;

/** Escape one CSV cell: quote when needed, and neutralise spreadsheet formulas. */
function escapeCell(value: string | number | null): string {
  if (value === null) return '';
  if (typeof value === 'number') return String(value);
  let s = value;
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // prevent CSV formula injection
  if (/[",\r\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function toCsv(rows: (string | number | null)[][]): string {
  return rows.map((row) => row.map(escapeCell).join(',')).join('\r\n') + '\r\n';
}

export function quoteToCsvRows(
  quote: OkQuote,
  labelFor: (line: PriceLine) => string,
  headers: { item: string; quantity: string; amount: string; totalUsd: string; totalEgp: string },
): (string | number | null)[][] {
  const rows: (string | number | null)[][] = [[headers.item, headers.quantity, headers.amount]];
  for (const line of quote.lines) {
    rows.push([labelFor(line), line.quantity, line.amountUsd]);
  }
  rows.push([headers.totalUsd, null, quote.totalUsd]);
  if (quote.totalEgp !== null) rows.push([headers.totalEgp, null, quote.totalEgp]);
  return rows;
}
