import { db } from '@/shared/db/database';
import { enqueueSync } from '@/shared/db/sync-queue';
import { createSyncMeta, newId, nowIso, touchSyncMeta } from '@/shared/lib/format';
import { DEFAULT_SHOP_ID, type ActorType } from '@/shared/types/common';
import { salesRepository } from './repository';
import { completeSaleSchema, type CompleteSaleInput } from './schemas';
import type { SaleItem, SaleRecord } from './types';

export const salesService = {
  async listRecent(limit = 50): Promise<SaleRecord[]> {
    return salesRepository.listRecent(limit);
  },

  async completeSale(raw: CompleteSaleInput, actor: ActorType = 'owner'): Promise<SaleRecord> {
    const input = completeSaleSchema.parse(raw);

    return db.transaction(
      'rw',
      [db.products, db.sales, db.transactions, db.auditLogs, db.syncQueue],
      async () => {
        const resolvedItems: SaleItem[] = [];
        let subtotal = 0;
        let totalCost = 0;

        for (const reqItem of input.items) {
          const product = await db.products.get(reqItem.productId);
          if (!product || product.deletedAt) {
            throw new Error(`Mahsulot topilmadi: ${reqItem.productId}`);
          }
          if (product.currency !== input.currency) {
            throw new Error(
              `"${product.name}" valyutasi (${product.currency}) savdo valyutasiga (${input.currency}) mos emas`
            );
          }
          if (product.stockQty < reqItem.quantity) {
            throw new Error(
              `Omborda "${product.name}" yetarli emas (qoldiq: ${product.stockQty} ${product.unit})`
            );
          }

          const unitPrice = reqItem.unitPrice ?? product.salePrice;
          const updatedProduct = {
            ...touchSyncMeta(product),
            stockQty: Math.round((product.stockQty - reqItem.quantity) * 1000) / 1000,
          };
          await db.products.put(updatedProduct);
          await enqueueSync(db.syncQueue, 'products', updatedProduct.id, 'upsert', updatedProduct);

          resolvedItems.push({
            productId: product.id,
            productName: product.name,
            quantity: reqItem.quantity,
            unitPrice,
            unitCost: product.costPrice,
          });
          subtotal += reqItem.quantity * unitPrice;
          totalCost += reqItem.quantity * product.costPrice;
        }

        const totalAmount = Math.max(0, Math.round((subtotal - input.discount) * 100) / 100);
        let paidCash = input.paidCash;
        let paidCard = input.paidCard;
        let debtAmount = input.debtAmount;

        if (input.paymentMethod === 'cash') {
          paidCash = totalAmount;
          paidCard = 0;
          debtAmount = 0;
        } else if (input.paymentMethod === 'card') {
          paidCash = 0;
          paidCard = totalAmount;
          debtAmount = 0;
        } else if (input.paymentMethod === 'debt') {
          paidCash = 0;
          paidCard = 0;
          debtAmount = totalAmount;
        } else {
          const sum = paidCash + paidCard + debtAmount;
          if (Math.abs(sum - totalAmount) > 0.01) {
            throw new Error(
              `Aralash to'lov yig'indisi (${sum}) jami summaga (${totalAmount}) teng bo'lishi kerak`
            );
          }
        }

        if (debtAmount > 0 && !input.customerId) {
          throw new Error('Nasiya savdo uchun mijozni tanlash majburiy');
        }

        const sale: SaleRecord = {
          ...createSyncMeta(),
          id: newId(),
          shopId: DEFAULT_SHOP_ID,
          customerId: input.customerId,
          items: resolvedItems,
          subtotal,
          discount: input.discount,
          totalAmount,
          totalCost: Math.round(totalCost * 100) / 100,
          grossProfit: Math.round((totalAmount - totalCost) * 100) / 100,
          paidCash,
          paidCard,
          debtAmount,
          currency: input.currency,
          paymentMethod: input.paymentMethod,
          status: 'completed',
          createdBy: actor,
        };
        await db.sales.put(sale);
        await enqueueSync(db.syncQueue, 'sales', sale.id, 'upsert', sale);

        let debtTxId: string | undefined;
        if (debtAmount > 0 && input.customerId) {
          debtTxId = newId();
          const tx = {
            ...createSyncMeta(),
            id: debtTxId,
            shopId: DEFAULT_SHOP_ID,
            entityType: 'customer' as const,
            entityId: input.customerId,
            type: 'debt' as const,
            amount: debtAmount,
            remainingAmount: debtAmount,
            currency: input.currency,
            sourceType: 'sale' as const,
            sourceId: sale.id,
            dueDate: input.dueDate,
            note: `Sotuv: ${resolvedItems.map((i) => `${i.productName} x${i.quantity}`).join(', ')}`,
            createdBy: actor,
          };
          await db.transactions.put(tx);
          await enqueueSync(db.syncQueue, 'transactions', tx.id, 'upsert', tx);
        }

        await db.auditLogs.put({
          id: newId(),
          shopId: DEFAULT_SHOP_ID,
          entityType: 'sale',
          entityId: sale.id,
          action: 'create_sale',
          actor,
          summary: `Sotuv: ${resolvedItems.map((i) => i.productName).join(', ')}`,
          afterSnapshot: { sale, debtTxId },
          reversible: true,
          createdAt: nowIso(),
        });

        return sale;
      }
    );
  },

  async refundSale(saleId: string, actor: ActorType = 'owner'): Promise<SaleRecord> {
    return db.transaction(
      'rw',
      [db.products, db.sales, db.transactions, db.auditLogs, db.syncQueue],
      async () => {
        const sale = await db.sales.get(saleId);
        if (!sale || sale.deletedAt) throw new Error('Sotuv topilmadi');
        if (sale.status === 'refunded') throw new Error('Bu sotuv allaqachon qaytarilgan');

        for (const item of sale.items) {
          const p = await db.products.get(item.productId);
          if (p && !p.deletedAt) {
            const restored = {
              ...touchSyncMeta(p),
              stockQty: Math.round((p.stockQty + item.quantity) * 1000) / 1000,
            };
            await db.products.put(restored);
            await enqueueSync(db.syncQueue, 'products', restored.id, 'upsert', restored);
          }
        }

        const refunded: SaleRecord = { ...touchSyncMeta(sale), status: 'refunded' };
        await db.sales.put(refunded);
        await enqueueSync(db.syncQueue, 'sales', refunded.id, 'upsert', refunded);

        if (sale.debtAmount > 0 && sale.customerId) {
          const linked = await db.transactions.where('sourceId').equals(sale.id).toArray();
          for (const tx of linked) {
            if (!tx.deletedAt && tx.type === 'debt') {
              const unpaid = Math.round((tx.remainingAmount ?? tx.amount) * 100) / 100;
              if (unpaid > 0) {
                const adj = {
                  ...createSyncMeta(),
                  id: newId(),
                  shopId: DEFAULT_SHOP_ID,
                  entityType: 'customer' as const,
                  entityId: sale.customerId,
                  type: 'adjustment' as const,
                  amount: unpaid,
                  currency: sale.currency,
                  sourceType: 'sale' as const,
                  sourceId: sale.id,
                  note: 'Sotuv qaytarildi (vozvrat)',
                  createdBy: actor,
                };
                await db.transactions.put(adj);
                await enqueueSync(db.syncQueue, 'transactions', adj.id, 'upsert', adj);
              }

              const closed = { ...touchSyncMeta(tx), remainingAmount: 0 };
              await db.transactions.put(closed);
              await enqueueSync(db.syncQueue, 'transactions', closed.id, 'upsert', closed);
            }
          }
        }

        const saleAuditLogs = await db.auditLogs.where('entityId').equals(sale.id).toArray();
        for (const log of saleAuditLogs) {
          if (log.action === 'create_sale' && log.reversible) {
            await db.auditLogs.put({ ...log, reversible: false });
          }
        }

        await db.auditLogs.put({
          id: newId(),
          shopId: DEFAULT_SHOP_ID,
          entityType: 'sale',
          entityId: refunded.id,
          action: 'refund_sale',
          actor,
          summary: `Sotuv qaytarildi`,
          beforeSnapshot: sale,
          afterSnapshot: refunded,
          reversible: false,
          createdAt: nowIso(),
        });

        return refunded;
      }
    );
  },
};
