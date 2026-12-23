import type { SyncMeta } from '@/shared/types/common';

export type CustomerRiskLevel = 'low' | 'medium' | 'high';

export interface Customer extends SyncMeta {
  id: string;
  shopId: string;
  name: string;
  alias?: string;
  phone?: string;
  creditLimitUZS?: number;
  creditLimitUSD?: number;
  riskLevel: CustomerRiskLevel;
  shareToken?: string;
}

export interface CustomerBalance {
  uzs: number;
  usd: number;
  overdueCount: number;
  dueSoonCount: number;
  nextDueDate?: string;
}
