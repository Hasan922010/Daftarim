import { describe, expect, it } from 'vitest';
import { parseLedgerImportRows } from '@/modules/customers/ledger-import';

describe('parseLedgerImportRows', () => {
  it('parses fenced JSON rows and drops invalid entries', () => {
    const raw = `\`\`\`json
[
  {"name": "Ali", "amount": 50000, "currency": "UZS", "dueDate": "2026-12-30", "note": "2 ta non"},
  {"name": "Vali", "amount": "120", "currency": "USD", "dueDate": "bad-date", "phone": "+998901234567"},
  {"name": "", "amount": 10000},
  {"name": "Soli", "amount": 0}
]
\`\`\``;

    const rows = parseLedgerImportRows(raw);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      selected: true,
      name: 'Ali',
      amount: 50000,
      currency: 'UZS',
      dueDate: '2026-12-30',
      note: '2 ta non',
    });
    expect(rows[1]).toMatchObject({
      selected: true,
      name: 'Vali',
      amount: 120,
      currency: 'USD',
      phone: '+998901234567',
      dueDate: undefined,
    });
  });

  it('returns empty array on malformed or non-array text', () => {
    expect(parseLedgerImportRows('no json here')).toEqual([]);
    expect(parseLedgerImportRows('[{broken}]')).toEqual([]);
  });
});
