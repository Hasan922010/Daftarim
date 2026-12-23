import { db } from '@/shared/db/database';
import type { Product, StockInRecord } from './types';

export const inventoryRepository = {
  async listProducts(): Promise<Product[]> {
    const all = await db.products.toArray();
    return all.filter((p) => !p.deletedAt).sort((a, b) => a.name.localeCompare(b.name));
  },

  async getProductById(id: string): Promise<Product | undefined> {
    const item = await db.products.get(id);
    return item && !item.deletedAt ? item : undefined;
  },

  async listStockIns(limit = 50): Promise<StockInRecord[]> {
    return db.stockIns
      .orderBy('createdAt')
      .reverse()
      .filter((s) => !s.deletedAt)
      .limit(limit)
      .toArray();
  },
};
