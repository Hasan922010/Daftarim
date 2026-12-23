import { z } from 'zod';
import { db } from '@/shared/db/database';
import { nowIso, todayKey } from '@/shared/lib/format';

const namedRowSchema = z.object({ id: z.string().min(1), name: z.string().min(1) }).passthrough();
const amountRowSchema = z
  .object({ id: z.string().min(1), amount: z.number().nonnegative() })
  .passthrough();
const saleRowSchema = z
  .object({ id: z.string().min(1), totalAmount: z.number().nonnegative() })
  .passthrough();
const baseRowSchema = z.object({ id: z.string().min(1) }).passthrough();

const backupPayloadSchema = z.object({
  version: z.literal(1),
  exportedAt: z.string(),
  customers: z.array(namedRowSchema),
  suppliers: z.array(namedRowSchema),
  products: z.array(namedRowSchema),
  stockIns: z.array(baseRowSchema),
  sales: z.array(saleRowSchema),
  transactions: z.array(amountRowSchema),
});

export const backupService = {
  async exportJson(): Promise<{ fileName: string; json: string }> {
    const [customers, suppliers, products, stockIns, sales, transactions] = await Promise.all([
      db.customers.toArray(),
      db.suppliers.toArray(),
      db.products.toArray(),
      db.stockIns.toArray(),
      db.sales.toArray(),
      db.transactions.toArray(),
    ]);

    const payload = {
      version: 1 as const,
      exportedAt: nowIso(),
      customers,
      suppliers,
      products,
      stockIns,
      sales,
      transactions,
    };
    const json = JSON.stringify(payload, null, 2);
    const fileName = `daftarim-backup-${todayKey()}.json`;

    if (typeof document !== 'undefined') {
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
    }

    return { fileName, json };
  },

  async importJson(rawText: string): Promise<{ counts: Record<string, number> }> {
    const parsed = backupPayloadSchema.parse(JSON.parse(rawText));

    await db.transaction(
      'rw',
      [
        db.customers,
        db.suppliers,
        db.products,
        db.stockIns,
        db.sales,
        db.transactions,
        db.auditLogs,
        db.syncQueue,
      ],
      async () => {
        await Promise.all([
          db.customers.clear(),
          db.suppliers.clear(),
          db.products.clear(),
          db.stockIns.clear(),
          db.sales.clear(),
          db.transactions.clear(),
          db.auditLogs.clear(),
          db.syncQueue.clear(),
        ]);
        if (parsed.customers.length) await db.customers.bulkPut(parsed.customers as never[]);
        if (parsed.suppliers.length) await db.suppliers.bulkPut(parsed.suppliers as never[]);
        if (parsed.products.length) await db.products.bulkPut(parsed.products as never[]);
        if (parsed.stockIns.length) await db.stockIns.bulkPut(parsed.stockIns as never[]);
        if (parsed.sales.length) await db.sales.bulkPut(parsed.sales as never[]);
        if (parsed.transactions.length) await db.transactions.bulkPut(parsed.transactions as never[]);
      }
    );

    return {
      counts: {
        customers: parsed.customers.length,
        products: parsed.products.length,
        sales: parsed.sales.length,
        transactions: parsed.transactions.length,
      },
    };
  },
};
