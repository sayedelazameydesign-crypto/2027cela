import { describe, it, expect } from 'vitest';
import { quoteToCsvRows, toCsv } from './quote';

describe('toCsv', () => {
  it('quotes cells with commas, quotes, and newlines', () => {
    expect(toCsv([['a,b', 'say "hi"', 'x\ny']])).toBe('"a,b","say ""hi""","x\ny"\r\n');
  });

  it('neutralises spreadsheet formulas typed by a visitor', () => {
    expect(toCsv([['=HYPERLINK("http://x")', '+1', '-2', '@cmd']])).toBe(
      `"'=HYPERLINK(""http://x"")",'+1,'-2,'@cmd\r\n`,
    );
  });

  it('keeps numbers as plain numbers and null as empty', () => {
    expect(toCsv([[1, null, 2.5]])).toBe('1,,2.5\r\n');
  });
});

describe('quoteToCsvRows', () => {
  const headers = {
    item: 'Item',
    quantity: 'Qty',
    amount: 'Amount',
    totalUsd: 'Total USD',
    totalEgp: 'Total EGP',
  };

  it('produces header, lines, totals, and EGP only when present', () => {
    const quote = {
      status: 'ok' as const,
      lines: [{ key: 'base' as const, quantity: 1, amountUsd: 100 }],
      totalUsd: 100,
      totalEgp: 5000,
    };
    const rows = quoteToCsvRows(quote, () => 'Landing page', headers);
    expect(rows).toEqual([
      ['Item', 'Qty', 'Amount'],
      ['Landing page', 1, 100],
      ['Total USD', null, 100],
      ['Total EGP', null, 5000],
    ]);

    const noEgp = quoteToCsvRows({ ...quote, totalEgp: null }, () => 'Landing page', headers);
    expect(noEgp).toHaveLength(3);
  });
});
