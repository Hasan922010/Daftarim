import type { ActorType, Currency, SyncMeta } from '@/shared/types/common';

export type TransactionType = 'debt' | 'payment' | 'adjustment';
export type LedgerEntityType = 'customer' | 'supplier';

export interface Transaction extends SyncMeta {
  id: string;
  shopId: string;
  entityType: LedgerEntityType;
  entityId: string;
  type: TransactionType;
  amount: number;
  currency: Currency;
  sourceType?: 'manual' | 'sale' | 'stock_in' | 'ai';
  sourceId?: string;
  dueDate?: string;
  note?: string;
  createdBy: ActorType;
  remainingAmount?: number;
}

export interface EntityBalances {
  UZS: number;
  USD: number;
  overdueCount: number;
  dueSoonCount: number;
  nextDueDate?: string;
}
