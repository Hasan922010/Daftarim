import Dexie, { type Table } from 'dexie';
import type { AuditLog, ShopSetting, SyncQueueItem } from '@/shared/types/common';
import type { Customer } from '@/modules/customers/types';
import type { Supplier } from '@/modules/suppliers/types';
import type { Product, StockInRecord } from '@/modules/inventory/types';
import type { SaleRecord } from '@/modules/sales/types';
import type { Transaction } from '@/modules/ledger/types';

export class QarzDaftarDB extends Dexie {
  customers!: Table<Customer, string>;
  suppliers!: Table<Supplier, string>;
  products!: Table<Product, string>;
  stockIns!: Table<StockInRecord, string>;
  sales!: Table<SaleRecord, string>;
  transactions!: Table<Transaction, string>;
  auditLogs!: Table<AuditLog, string>;
  syncQueue!: Table<SyncQueueItem, string>;
  settings!: Table<ShopSetting, string>;

  constructor() {
    super('qarz_daftar_v2');
    this.version(1).stores({
      customers: 'id, shopId, name, phone, syncStatus, deletedAt',
      suppliers: 'id, shopId, name, phone, syncStatus, deletedAt',
      products: 'id, shopId, name, barcode, category, stockQty, syncStatus, deletedAt',
      stockIns: 'id, shopId, supplierId, createdAt, syncStatus, deletedAt',
      sales: 'id, shopId, customerId, paymentMethod, status, createdAt, syncStatus, deletedAt',
      transactions:
        'id, shopId, entityType, entityId, type, currency, dueDate, createdAt, sourceId, syncStatus, deletedAt',
      auditLogs: 'id, shopId, entityId, reversible, createdAt',
      syncQueue: 'id, table, entityId, status, createdAt',
      settings: 'key',
    });
  }
}

export const db = new QarzDaftarDB();
