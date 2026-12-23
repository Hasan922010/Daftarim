import { db } from '@/shared/db/database';
import { enqueueSync } from '@/shared/db/sync-queue';
import { createSyncMeta, newId, nowIso, touchSyncMeta } from '@/shared/lib/format';
import { DEFAULT_SHOP_ID, type ActorType } from '@/shared/types/common';
import { inventoryRepository } from './repository';
import {
  productInputSchema,
  stockInInputSchema,
  type ProductInput,
  type StockInInput,
} from './schemas';
import type { Product, StockInItem, StockInRecord } from './types';

export const inventoryService = {
  async listProducts(): Promise<Product[]> {
    return inventoryRepository.listProducts();
  },

  async getLowStockProducts(): Promise<Product[]> {
    const products = await inventoryRepository.listProducts();
    return products.filter((p) => p.stockQty <= p.minStockQty);
  },

  async findProducts(query: string): Promise<Product[]> {
    const q = query.trim().toLowerCase();
    const list = await inventoryRepository.listProducts();
    if (!q) return list;
    return list.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.barcode && p.barcode.toLowerCase().includes(q)) ||
        (p.category && p.category.toLowerCase().includes(q))
    );
  },

  async createProduct(raw: ProductInput, actor: ActorType = 'owner'): Promise<Product> {
    const input = productInputSchema.parse(raw);
    const product: Product = {
      ...createSyncMeta(),
      id: newId(),
      shopId: DEFAULT_SHOP_ID,
      ...input,
      barcode: input.barcode || undefined,
      category: input.category || undefined,
    };

    await db.transaction('rw', [db.products, db.auditLogs, db.syncQueue], async () => {
      await db.products.put(product);
      await db.auditLogs.put({
        id: newId(),
        shopId: DEFAULT_SHOP_ID,
        entityType: 'product',
        entityId: product.id,
        action: 'create_product',
        actor,
        summary: `Yangi mahsulot: ${product.name}`,
        afterSnapshot: product,
        reversible: true,
        createdAt: nowIso(),
      });
      await enqueueSync(db.syncQueue, 'products', product.id, 'upsert', product);
    });

    return product;
  },

  async updateProduct(
    id: string,
    patch: Partial<ProductInput>,
    actor: ActorType = 'owner'
  ): Promise<Product> {
    const existing = await inventoryRepository.getProductById(id);
    if (!existing) throw new Error('Mahsulot topilmadi');
    const merged = productInputSchema.parse({
      name: patch.name ?? existing.name,
      barcode: patch.barcode ?? existing.barcode,
      category: patch.category ?? existing.category,
      unit: patch.unit ?? existing.unit,
      costPrice: patch.costPrice ?? existing.costPrice,
      salePrice: patch.salePrice ?? existing.salePrice,
      stockQty: patch.stockQty ?? existing.stockQty,
      minStockQty: patch.minStockQty ?? existing.minStockQty,
      currency: patch.currency ?? existing.currency,
    });
    const updated: Product = { ...touchSyncMeta(existing), ...merged };

    await db.transaction('rw', [db.products, db.auditLogs, db.syncQueue], async () => {
      await db.products.put(updated);
      await db.auditLogs.put({
        id: newId(),
        shopId: DEFAULT_SHOP_ID,
        entityType: 'product',
        entityId: updated.id,
        action: 'update_product',
        actor,
        summary: `Mahsulot yangilandi: ${updated.name}`,
        beforeSnapshot: existing,
        afterSnapshot: updated,
        reversible: false,
        createdAt: nowIso(),
      });
      await enqueueSync(db.syncQueue, 'products', updated.id, 'upsert', updated);
    });

    return updated;
  },

  async deleteProduct(id: string, actor: ActorType = 'owner'): Promise<Product> {
    const existing = await inventoryRepository.getProductById(id);
    if (!existing) throw new Error('Mahsulot topilmadi');
    const archived: Product = { ...touchSyncMeta(existing), deletedAt: nowIso() };

    await db.transaction('rw', [db.products, db.auditLogs, db.syncQueue], async () => {
      await db.products.put(archived);
      await db.auditLogs.put({
        id: newId(),
        shopId: DEFAULT_SHOP_ID,
        entityType: 'product',
        entityId: archived.id,
        action: 'delete_product',
        actor,
        summary: `Mahsulot o'chirildi: ${archived.name}`,
        beforeSnapshot: existing,
        reversible: false,
        createdAt: nowIso(),
      });
      await enqueueSync(db.syncQueue, 'products', archived.id, 'delete');
    });

    return archived;
  },

  async stockIn(raw: StockInInput, actor: ActorType = 'owner'): Promise<StockInRecord> {
    const input = stockInInputSchema.parse(raw);

    return db.transaction(
      'rw',
      [db.products, db.stockIns, db.transactions, db.auditLogs, db.syncQueue],
      async () => {
        const resolvedItems: StockInItem[] = [];
        const beforeProducts: Product[] = [];
        let totalAmount = 0;

        for (const item of input.items) {
          const product = await db.products.get(item.productId);
          if (!product || product.deletedAt) {
            throw new Error(`Mahsulot topilmadi: ${item.productId}`);
          }
          if (product.currency !== input.currency) {
            throw new Error(
              `"${product.name}" valyutasi (${product.currency}) kirim valyutasiga (${input.currency}) mos emas`
            );
          }

          beforeProducts.push({ ...product });
          const nextQty = product.stockQty + item.quantity;
          // Weighted average cost prevents old inventory value from jumping abruptly.
          const weightedCost =
            product.stockQty > 0
              ? (product.stockQty * product.costPrice + item.quantity * item.unitCost) / nextQty
              : item.unitCost;

          const updatedProduct: Product = {
            ...touchSyncMeta(product),
            stockQty: nextQty,
            costPrice: Math.round(weightedCost * 100) / 100,
          };
          await db.products.put(updatedProduct);
          await enqueueSync(db.syncQueue, 'products', updatedProduct.id, 'upsert', updatedProduct);

          resolvedItems.push({
            productId: product.id,
            productName: product.name,
            quantity: item.quantity,
            unitCost: item.unitCost,
          });
          totalAmount += item.quantity * item.unitCost;
        }

        const paidAmount =
          input.paymentMethod === 'debt'
            ? 0
            : input.paidAmount !== undefined
              ? Math.min(input.paidAmount, totalAmount)
              : totalAmount;
        const supplierDebt = Math.max(0, totalAmount - paidAmount);

        if (supplierDebt > 0 && !input.supplierId) {
          throw new Error("Nasiya kirim uchun yetkazib beruvchini tanlang");
        }

        const record: StockInRecord = {
          ...createSyncMeta(),
          id: newId(),
          shopId: DEFAULT_SHOP_ID,
          supplierId: input.supplierId,
          items: resolvedItems,
          totalAmount,
          paidAmount,
          currency: input.currency,
          paymentMethod: input.paymentMethod,
          note: input.note,
          createdBy: actor,
        };
        await db.stockIns.put(record);
        await enqueueSync(db.syncQueue, 'stockIns', record.id, 'upsert', record);

        let createdTxId: string | undefined;
        if (supplierDebt > 0 && input.supplierId) {
          const txId = newId();
          createdTxId = txId;
          const tx = {
            ...createSyncMeta(),
            id: txId,
            shopId: DEFAULT_SHOP_ID,
            entityType: 'supplier' as const,
            entityId: input.supplierId,
            type: 'debt' as const,
            amount: supplierDebt,
            remainingAmount: supplierDebt,
            currency: input.currency,
            sourceType: 'stock_in' as const,
            sourceId: record.id,
            note: input.note ?? 'Tovar kirimidan qarz',
            createdBy: actor,
          };
          await db.transactions.put(tx);
          await enqueueSync(db.syncQueue, 'transactions', tx.id, 'upsert', tx);
        }

        await db.auditLogs.put({
          id: newId(),
          shopId: DEFAULT_SHOP_ID,
          entityType: 'stock_in',
          entityId: record.id,
          action: 'stock_in',
          actor,
          summary: `Kirim: ${resolvedItems.length} xil mahsulot`,
          beforeSnapshot: { products: beforeProducts },
          afterSnapshot: { record, createdTxId },
          reversible: true,
          createdAt: nowIso(),
        });

        return record;
      }
    );
  },

  async listStockIns(limit = 50): Promise<StockInRecord[]> {
    return inventoryRepository.listStockIns(limit);
  },
};
