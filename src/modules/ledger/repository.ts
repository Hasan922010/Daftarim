import { db } from '@/shared/db/database';
import type { LedgerEntityType, Transaction } from './types';

export const ledgerRepository = {
  async listAllActive(): Promise<Transaction[]> {
    const all = await db.transactions.toArray();
    return all
      .filter((t) => !t.deletedAt)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async listByEntity(entityType: LedgerEntityType, entityId: string): Promise<Transaction[]> {
    const rows = await db.transactions.where('entityId').equals(entityId).toArray();
    return rows
      .filter((t) => t.entityType === entityType && !t.deletedAt)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
};
