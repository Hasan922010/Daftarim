import type { SyncMeta } from '@/shared/types/common';

export interface Supplier extends SyncMeta {
  id: string;
  shopId: string;
  name: string;
  phone?: string;
  note?: string;
}
