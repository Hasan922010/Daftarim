import { db } from '@/shared/db/database';
import { enqueueSync } from '@/shared/db/sync-queue';
import { nowIso, touchSyncMeta } from '@/shared/lib/format';
import type { Product, StockInRecord } from '@/modules/inventory/types';
import type { SaleRecord } from '@/modules/sales/types';
import type { FifoAllocation } from './service';
import type { Transaction } from './types';

export const undoManager = {
  async getLatestReversible() {
    const logs = await db.auditLogs.orderBy('createdAt').reverse().toArray();
    return logs.find((l) => l.reversible && !l.revertedAt) ?? null;
  },

  async undoLastAction(): Promise<{ undone: boolean; summary: string }> {
    return db.transaction(
      'rw',
      [db.customers, db.suppliers, db.products, db.stockIns, db.sales, db.transactions, db.auditLogs, db.syncQueue],
      async () => {
        const latest = await undoManager.getLatestReversible();
        if (!latest) return { undone: false, summary: 'Bekor qilinadigan amal topilmadi' };

        if (latest.action === 'add_debt') {
          const snap = latest.afterSnapshot as { transaction: Transaction };
          const tx = await db.transactions.get(snap.transaction.id);
          if (tx && !tx.deletedAt) {
            const archived = { ...touchSyncMeta(tx), deletedAt: nowIso() };
            await db.transactions.put(archived);
            await enqueueSync(db.syncQueue, 'transactions', archived.id, 'delete');
          }
        } else if (latest.action === 'record_payment') {
          const snap = latest.afterSnapshot as {
            transaction: Transaction;
            allocations: FifoAllocation[];
          };
          const tx = await db.transactions.get(snap.transaction.id);
          if (tx && !tx.deletedAt) {
            const archived = { ...touchSyncMeta(tx), deletedAt: nowIso() };
            await db.transactions.put(archived);
            await enqueueSync(db.syncQueue, 'transactions', archived.id, 'delete');
          }
          for (const alloc of snap.allocations) {
            const debt = await db.transactions.get(alloc.debtId);
            if (debt && !debt.deletedAt) {
              const restored = { ...touchSyncMeta(debt), remainingAmount: alloc.previousRemaining };
              await db.transactions.put(restored);
              await enqueueSync(db.syncQueue, 'transactions', restored.id, 'upsert', restored);
            }
          }
        } else if (latest.action === 'delete_transaction') {
          const snap = latest.beforeSnapshot as { transaction: Transaction };
          const tx = await db.transactions.get(snap.transaction.id);
          if (tx) {
            const restored = { ...touchSyncMeta(tx), deletedAt: undefined };
            await db.transactions.put(restored);
            await enqueueSync(db.syncQueue, 'transactions', restored.id, 'upsert', restored);
          }
        } else if (latest.action === 'update_due_date') {
          const snap = latest.beforeSnapshot as { dueDate?: string };
          const tx = await db.transactions.get(latest.entityId);
          if (tx && !tx.deletedAt) {
            const restored = { ...touchSyncMeta(tx), dueDate: snap.dueDate };
            await db.transactions.put(restored);
            await enqueueSync(db.syncQueue, 'transactions', restored.id, 'upsert', restored);
          }
        } else if (latest.action === 'create_sale') {
          const snap = latest.afterSnapshot as { sale: SaleRecord; debtTxId?: string };
          const sale = await db.sales.get(snap.sale.id);
          if (sale && !sale.deletedAt && sale.status !== 'refunded') {
            for (const item of sale.items) {
              const p = await db.products.get(item.productId);
              if (p) {
                const restored = { ...touchSyncMeta(p), stockQty: p.stockQty + item.quantity };
                await db.products.put(restored);
                await enqueueSync(db.syncQueue, 'products', restored.id, 'upsert', restored);
              }
            }
            const archivedSale = { ...touchSyncMeta(sale), deletedAt: nowIso() };
            await db.sales.put(archivedSale);
            await enqueueSync(db.syncQueue, 'sales', archivedSale.id, 'delete');
            if (snap.debtTxId) {
              const debtTx = await db.transactions.get(snap.debtTxId);
              if (debtTx && !debtTx.deletedAt) {
                const archivedTx = { ...touchSyncMeta(debtTx), deletedAt: nowIso() };
                await db.transactions.put(archivedTx);
                await enqueueSync(db.syncQueue, 'transactions', archivedTx.id, 'delete');
              }
            }
          }
        } else if (latest.action === 'stock_in') {
          const before = latest.beforeSnapshot as { products: Product[] };
          const after = latest.afterSnapshot as { record: StockInRecord; createdTxId?: string };
          const prevMap = new Map(before.products.map((p) => [p.id, p]));
          for (const item of after.record.items) {
            const current = await db.products.get(item.productId);
            if (!current) continue;
            const prev = prevMap.get(item.productId);
            const restored = {
              ...touchSyncMeta(current),
              stockQty: Math.max(0, Math.round((current.stockQty - item.quantity) * 1000) / 1000),
              costPrice: prev ? prev.costPrice : current.costPrice,
            };
            await db.products.put(restored);
            await enqueueSync(db.syncQueue, 'products', restored.id, 'upsert', restored);
          }
          const rec = await db.stockIns.get(after.record.id);
          if (rec && !rec.deletedAt) {
            const archived = { ...touchSyncMeta(rec), deletedAt: nowIso() };
            await db.stockIns.put(archived);
            await enqueueSync(db.syncQueue, 'stockIns', archived.id, 'delete');
          }
          if (after.createdTxId) {
            const tx = await db.transactions.get(after.createdTxId);
            if (tx && !tx.deletedAt) {
              const archivedTx = { ...touchSyncMeta(tx), deletedAt: nowIso() };
              await db.transactions.put(archivedTx);
              await enqueueSync(db.syncQueue, 'transactions', archivedTx.id, 'delete');
            }
          }
        } else if (latest.action === 'create_customer') {
          const c = await db.customers.get(latest.entityId);
          if (c && !c.deletedAt) {
            const archived = { ...touchSyncMeta(c), deletedAt: nowIso() };
            await db.customers.put(archived);
            await enqueueSync(db.syncQueue, 'customers', archived.id, 'delete');
          }
        } else if (latest.action === 'create_product') {
          const p = await db.products.get(latest.entityId);
          if (p && !p.deletedAt) {
            const archived = { ...touchSyncMeta(p), deletedAt: nowIso() };
            await db.products.put(archived);
            await enqueueSync(db.syncQueue, 'products', archived.id, 'delete');
          }
        } else if (latest.action === 'create_supplier') {
          const s = await db.suppliers.get(latest.entityId);
          if (s && !s.deletedAt) {
            const archived = { ...touchSyncMeta(s), deletedAt: nowIso() };
            await db.suppliers.put(archived);
            await enqueueSync(db.syncQueue, 'suppliers', archived.id, 'delete');
          }
        }

        await db.auditLogs.put({ ...latest, revertedAt: nowIso() });
        return { undone: true, summary: `Bekor qilindi: ${latest.summary}` };
      }
    );
  },
};
