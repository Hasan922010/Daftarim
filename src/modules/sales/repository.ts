import { db } from '@/shared/db/database';
import type { SaleRecord } from './types';

export const salesRepository = {
  async listRecent(limit = 50): Promise<SaleRecord[]> {
    return db.sales
      .orderBy('createdAt')
      .reverse()
      .filter((s) => !s.deletedAt)
      .limit(limit)
      .toArray();
  },
};
