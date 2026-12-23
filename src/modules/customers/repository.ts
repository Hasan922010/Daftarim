import { db } from '@/shared/db/database';
import type { Customer } from './types';

export const customerRepository = {
  async listActive(): Promise<Customer[]> {
    const all = await db.customers.toArray();
    return all.filter((c) => !c.deletedAt).sort((a, b) => a.name.localeCompare(b.name));
  },

  async getById(id: string): Promise<Customer | undefined> {
    const item = await db.customers.get(id);
    return item && !item.deletedAt ? item : undefined;
  },

  async save(customer: Customer): Promise<void> {
    await db.customers.put(customer);
  },
};
