import { hashPin, verifyPin } from '@/shared/lib/crypto';
import { nowIso } from '@/shared/lib/format';
import type { UserRole } from '@/shared/types/common';
import { authRepository } from './repository';
import type { AuthProfile } from './types';

export const authService = {
  async getProfile(): Promise<AuthProfile | null> {
    return authRepository.getProfile();
  },

  async setupShop(shopName: string, pin: string, role: UserRole = 'owner'): Promise<AuthProfile> {
    const trimmed = shopName.trim();
    if (!trimmed) throw new Error("Do'kon nomini kiriting");
    const pinHash = await hashPin(pin);
    const profile: AuthProfile = {
      shopName: trimmed,
      pinHash,
      role,
      createdAt: nowIso(),
    };
    await authRepository.saveProfile(profile);
    return profile;
  },

  async unlockWithPin(pin: string): Promise<AuthProfile | null> {
    const profile = await authRepository.getProfile();
    if (!profile) return null;
    const valid = await verifyPin(pin, profile.pinHash);
    return valid ? profile : null;
  },

  async setRole(role: UserRole): Promise<AuthProfile | null> {
    const profile = await authRepository.getProfile();
    if (!profile) return null;
    const updated = { ...profile, role };
    await authRepository.saveProfile(updated);
    return updated;
  },
};
