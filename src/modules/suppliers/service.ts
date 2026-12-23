import { db } from '@/shared/db/database';
import { enqueueSync } from '@/shared/db/sync-queue';
import { createSyncMeta, newId, nowIso, touchSyncMeta } from '@/shared/lib/format';
import { DEFAULT_SHOP_ID, type ActorType } from '@/shared/types/common';
import { supplierRepository } from './repository';
import { supplierInputSchema, type SupplierInput } from './schemas';
import type { Supplier } from './types';

export const supplierService = {
  async list(): Promise<Supplier[]> {
    return supplierRepository.listActive();
  },

  async getById(id: string): Promise<Supplier | undefined> {
    return supplierRepository.getById(id);
  },

  async create(raw: SupplierInput, actor: ActorType = 'owner'): Promise<Supplier> {
    const input = supplierInputSchema.parse(raw);
    const supplier: Supplier = {
      ...createSyncMeta(),
      id: newId(),
      shopId: DEFAULT_SHOP_ID,
      name: input.name,
      phone: input.phone || undefined,
      note: input.note || undefined,
    };

    await db.transaction('rw', [db.suppliers, db.auditLogs, db.syncQueue], async () => {
      await db.suppliers.put(supplier);
      await db.auditLogs.put({
        id: newId(),
        shopId: DEFAULT_SHOP_ID,
        entityType: 'supplier',
        entityId: supplier.id,
        action: 'create_supplier',
        actor,
        summary: `Yangi yetkazib beruvchi: ${supplier.name}`,
        afterSnapshot: supplier,
        reversible: true,
        createdAt: nowIso(),
      });
      await enqueueSync(db.syncQueue, 'suppliers', supplier.id, 'upsert', supplier);
    });

    return supplier;
  },

  async update(id: string, patch: Partial<SupplierInput>, actor: ActorType = 'owner'): Promise<Supplier> {
    const existing = await supplierRepository.getById(id);
    if (!existing) throw new Error('Yetkazib beruvchi topilmadi');
    const merged = supplierInputSchema.parse({
      name: patch.name ?? existing.name,
      phone: patch.phone ?? existing.phone,
      note: patch.note ?? existing.note,
    });
    const updated: Supplier = { ...touchSyncMeta(existing), ...merged };

    await db.transaction('rw', [db.suppliers, db.auditLogs, db.syncQueue], async () => {
      await db.suppliers.put(updated);
      await db.auditLogs.put({
        id: newId(),
        shopId: DEFAULT_SHOP_ID,
        entityType: 'supplier',
        entityId: updated.id,
        action: 'update_supplier',
        actor,
        summary: `Yetkazib beruvchi yangilandi: ${updated.name}`,
        beforeSnapshot: existing,
        afterSnapshot: updated,
        reversible: false,
        createdAt: nowIso(),
      });
      await enqueueSync(db.syncQueue, 'suppliers', updated.id, 'upsert', updated);
    });

    return updated;
  },

  async softDelete(id: string, actor: ActorType = 'owner'): Promise<Supplier> {
    const existing = await supplierRepository.getById(id);
    if (!existing) throw new Error('Yetkazib beruvchi topilmadi');
    const archived: Supplier = { ...touchSyncMeta(existing), deletedAt: nowIso() };

    await db.transaction('rw', [db.suppliers, db.auditLogs, db.syncQueue], async () => {
      await db.suppliers.put(archived);
      await db.auditLogs.put({
        id: newId(),
        shopId: DEFAULT_SHOP_ID,
        entityType: 'supplier',
        entityId: archived.id,
        action: 'delete_supplier',
        actor,
        summary: `Yetkazib beruvchi o'chirildi: ${archived.name}`,
        beforeSnapshot: existing,
        reversible: false,
        createdAt: nowIso(),
      });
      await enqueueSync(db.syncQueue, 'suppliers', archived.id, 'delete');
    });

    return archived;
  },
};
