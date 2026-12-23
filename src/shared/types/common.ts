export type Currency = 'UZS' | 'USD';
export type UserRole = 'owner' | 'staff';
export type SyncStatus = 'pending' | 'synced' | 'conflict';
export type PaymentMethod = 'cash' | 'card' | 'debt' | 'mixed';
export type ActorType = 'owner' | 'staff' | 'ai';

export interface SyncMeta {
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
  syncStatus: SyncStatus;
  clientMutationId: string;
}

export interface AuditLog {
  id: string;
  shopId: string;
  entityType: 'customer' | 'supplier' | 'product' | 'stock_in' | 'sale' | 'transaction';
  entityId: string;
  action: string;
  actor: ActorType;
  summary: string;
  beforeSnapshot?: unknown;
  afterSnapshot?: unknown;
  reversible: boolean;
  revertedAt?: string;
  createdAt: string;
}

export interface SyncQueueItem {
  id: string;
  table: string;
  entityId: string;
  operation: 'upsert' | 'delete';
  payload?: unknown;
  status: 'pending' | 'synced' | 'failed';
  createdAt: string;
}

export interface ShopSetting {
  key: string;
  value: unknown;
}

export type Result<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export const DEFAULT_SHOP_ID = 'local-shop';
