import { db } from '@/shared/db/database';
import { enqueueSync } from '@/shared/db/sync-queue';
import { createSyncMeta, newId, nowIso, touchSyncMeta } from '@/shared/lib/format';
import { DEFAULT_SHOP_ID, type ActorType } from '@/shared/types/common';
import { customerRepository } from './repository';
import { customerInputSchema, type CustomerInput } from './schemas';
import type { Customer, CustomerRiskLevel } from './types';

export const customerService = {
  async list(): Promise<Customer[]> {
    return customerRepository.listActive();
  },

  async getById(id: string): Promise<Customer | undefined> {
    return customerRepository.getById(id);
  },

  async search(query: string): Promise<Customer[]> {
    const q = query.trim().toLowerCase();
    const list = await customerRepository.listActive();
    if (!q) return list;
    return list.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.alias && c.alias.toLowerCase().includes(q)) ||
        (c.phone && c.phone.toLowerCase().includes(q))
    );
  },

  async create(raw: CustomerInput, actor: ActorType = 'owner'): Promise<Customer> {
    const input = customerInputSchema.parse(raw);
    const customer: Customer = {
      ...createSyncMeta(),
      id: newId(),
      shopId: DEFAULT_SHOP_ID,
      name: input.name,
      alias: input.alias || undefined,
      phone: input.phone || undefined,
      creditLimitUZS: input.creditLimitUZS,
      creditLimitUSD: input.creditLimitUSD,
      riskLevel: 'low',
      shareToken: newId().slice(0, 12),
    };

    await db.transaction('rw', [db.customers, db.auditLogs, db.syncQueue], async () => {
      await db.customers.put(customer);
      await db.auditLogs.put({
        id: newId(),
        shopId: DEFAULT_SHOP_ID,
        entityType: 'customer',
        entityId: customer.id,
        action: 'create_customer',
        actor,
        summary: `Yangi mijoz: ${customer.name}`,
        afterSnapshot: customer,
        reversible: true,
        createdAt: nowIso(),
      });
      await enqueueSync(db.syncQueue, 'customers', customer.id, 'upsert', customer);
    });

    return customer;
  },

  async update(id: string, patch: Partial<CustomerInput>, actor: ActorType = 'owner'): Promise<Customer> {
    const existing = await customerRepository.getById(id);
    if (!existing) throw new Error('Mijoz topilmadi');
    const merged = customerInputSchema.parse({
      name: patch.name ?? existing.name,
      alias: patch.alias ?? existing.alias,
      phone: patch.phone ?? existing.phone,
      creditLimitUZS: patch.creditLimitUZS ?? existing.creditLimitUZS,
      creditLimitUSD: patch.creditLimitUSD ?? existing.creditLimitUSD,
    });
    const updated: Customer = {
      ...touchSyncMeta(existing),
      ...merged,
    };

    await db.transaction('rw', [db.customers, db.auditLogs, db.syncQueue], async () => {
      await db.customers.put(updated);
      await db.auditLogs.put({
        id: newId(),
        shopId: DEFAULT_SHOP_ID,
        entityType: 'customer',
        entityId: updated.id,
        action: 'update_customer',
        actor,
        summary: `Mijoz yangilandi: ${updated.name}`,
        beforeSnapshot: existing,
        afterSnapshot: updated,
        reversible: false,
        createdAt: nowIso(),
      });
      await enqueueSync(db.syncQueue, 'customers', updated.id, 'upsert', updated);
    });

    return updated;
  },

  async mergeCustomers(sourceId: string, targetId: string, actor: ActorType = 'owner'): Promise<void> {
    if (sourceId === targetId) throw new Error("Bir xil mijozni birlashtirib bo'lmaydi");
    await db.transaction(
      'rw',
      [db.customers, db.transactions, db.sales, db.auditLogs, db.syncQueue],
      async () => {
        const source = await db.customers.get(sourceId);
        const target = await db.customers.get(targetId);
        if (!source || source.deletedAt || !target || target.deletedAt) {
          throw new Error('Mijozlar topilmadi');
        }

        const txs = await db.transactions.where('entityId').equals(sourceId).toArray();
        for (const tx of txs) {
          if (tx.entityType === 'customer' && !tx.deletedAt) {
            const moved = { ...touchSyncMeta(tx), entityId: targetId };
            await db.transactions.put(moved);
            await enqueueSync(db.syncQueue, 'transactions', moved.id, 'upsert', moved);
          }
        }

        const sales = await db.sales.where('customerId').equals(sourceId).toArray();
        for (const sale of sales) {
          if (!sale.deletedAt) {
            const moved = { ...touchSyncMeta(sale), customerId: targetId };
            await db.sales.put(moved);
            await enqueueSync(db.syncQueue, 'sales', moved.id, 'upsert', moved);
          }
        }

        const archived = { ...touchSyncMeta(source), deletedAt: nowIso() };
        await db.customers.put(archived);
        await enqueueSync(db.syncQueue, 'customers', archived.id, 'delete');

        await db.auditLogs.put({
          id: newId(),
          shopId: DEFAULT_SHOP_ID,
          entityType: 'customer',
          entityId: targetId,
          action: 'merge_customers',
          actor,
          summary: `"${source.name}" -> "${target.name}" ga birlashtirildi`,
          beforeSnapshot: { source, target },
          reversible: false,
          createdAt: nowIso(),
        });
      }
    );
  },

  async softDelete(id: string, actor: ActorType = 'owner'): Promise<Customer> {
    const existing = await customerRepository.getById(id);
    if (!existing) throw new Error('Mijoz topilmadi');
    const archived: Customer = { ...touchSyncMeta(existing), deletedAt: nowIso() };

    await db.transaction('rw', [db.customers, db.auditLogs, db.syncQueue], async () => {
      await db.customers.put(archived);
      await db.auditLogs.put({
        id: newId(),
        shopId: DEFAULT_SHOP_ID,
        entityType: 'customer',
        entityId: archived.id,
        action: 'delete_customer',
        actor,
        summary: `Mijoz o'chirildi: ${archived.name}`,
        beforeSnapshot: existing,
        reversible: false,
        createdAt: nowIso(),
      });
      await enqueueSync(db.syncQueue, 'customers', archived.id, 'delete');
    });

    return archived;
  },

  computeRiskLevel(overdueCount: number, balanceUZS: number, limitUZS?: number): CustomerRiskLevel {
    if (overdueCount > 0 || (limitUZS !== undefined && limitUZS > 0 && balanceUZS > limitUZS)) {
      return 'high';
    }
    if (limitUZS !== undefined && limitUZS > 0 && balanceUZS >= limitUZS * 0.8) {
      return 'medium';
    }
    return 'low';
  },
};
