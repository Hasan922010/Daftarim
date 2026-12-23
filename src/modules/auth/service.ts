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
    if (await verifyPin(pin, profile.pinHash)) {
      if (profile.staffPinHash && profile.role !== 'owner') {
        const updated: AuthProfile = { ...profile, role: 'owner' };
        await authRepository.saveProfile(updated);
        return updated;
      }
      return profile;
    }
    if (profile.staffPinHash && (await verifyPin(pin, profile.staffPinHash))) {
      if (profile.role !== 'staff') {
        const updated: AuthProfile = { ...profile, role: 'staff' };
        await authRepository.saveProfile(updated);
        return updated;
      }
      return profile;
    }
    return null;
  },

  async verifyOwnerPin(pin: string): Promise<boolean> {
    const profile = await authRepository.getProfile();
    if (!profile) return false;
    return verifyPin(pin, profile.pinHash);
  },

  async setStaffPin(pin: string | null): Promise<AuthProfile | null> {
    const profile = await authRepository.getProfile();
    if (!profile) return null;
    const clean = pin?.trim() ?? '';
    if (!clean) {
      const updated: AuthProfile = { ...profile, staffPinHash: undefined };
      await authRepository.saveProfile(updated);
      return updated;
    }
    if (await verifyPin(clean, profile.pinHash)) {
      throw new Error("Sotuvchi PIN kodi do'kon egasi PIN kodidan farqli bo'lishi kerak");
    }
    const staffPinHash = await hashPin(clean);
    const updated: AuthProfile = { ...profile, staffPinHash };
    await authRepository.saveProfile(updated);
    return updated;
  },

  async setRole(role: UserRole): Promise<AuthProfile | null> {
    const profile = await authRepository.getProfile();
    if (!profile) return null;
    const updated = { ...profile, role };
    await authRepository.saveProfile(updated);
    return updated;
  },
};
