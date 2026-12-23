import type { UserRole } from '@/shared/types/common';

export interface AuthProfile {
  shopName: string;
  pinHash: string;
  role: UserRole;
  createdAt: string;
}
