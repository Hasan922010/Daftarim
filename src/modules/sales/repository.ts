import { db } from '@/shared/db/database';
import type { SaleRecord } from './types';

export const salesRepository = {
  async listRecent(limit = 50): Promise<SaleRecord[]> {
    const all = await db.sales.toArray();
    return all
      .filter((s) => !s.deletedAt)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
  },
};
