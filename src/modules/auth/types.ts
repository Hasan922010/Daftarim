import type { UserRole } from '@/shared/types/common';

export interface AuthProfile {
  shopName: string;
  pinHash: string;
  staffPinHash?: string;
  role: UserRole;
  createdAt: string;
}
