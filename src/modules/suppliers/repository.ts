import { db } from '@/shared/db/database';
import type { Supplier } from './types';

export const supplierRepository = {
  async listActive(): Promise<Supplier[]> {
    const all = await db.suppliers.toArray();
    return all.filter((s) => !s.deletedAt).sort((a, b) => a.name.localeCompare(b.name));
  },
  async getById(id: string): Promise<Supplier | undefined> {
    const item = await db.suppliers.get(id);
    return item && !item.deletedAt ? item : undefined;
  },
};
