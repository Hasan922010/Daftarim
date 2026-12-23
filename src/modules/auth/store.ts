import { create } from 'zustand';
import type { UserRole } from '@/shared/types/common';
import { authService } from './service';
import type { AuthProfile } from './types';

interface AuthState {
  profile: AuthProfile | null;
  initialized: boolean;
  locked: boolean;
  loading: boolean;
  load: () => Promise<void>;
  setup: (shopName: string, pin: string) => Promise<void>;
  unlock: (pin: string) => Promise<boolean>;
  lock: () => void;
  switchRole: (role: UserRole, pin?: string) => Promise<boolean>;
  setStaffPin: (pin: string | null) => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  profile: null,
  initialized: false,
  locked: true,
  loading: true,
  load: async () => {
    const profile = await authService.getProfile();
    set({
      profile,
      initialized: Boolean(profile),
      locked: Boolean(profile),
      loading: false,
    });
  },
  setup: async (shopName, pin) => {
    const profile = await authService.setupShop(shopName, pin, 'owner');
    set({ profile, initialized: true, locked: false });
  },
  unlock: async (pin) => {
    const profile = await authService.unlockWithPin(pin);
    if (!profile) return false;
    set({ profile, locked: false });
    return true;
  },
  lock: () => set((s) => (s.initialized ? { locked: true } : s)),
  switchRole: async (role, pin) => {
    const current = get().profile;
    if (!current) return false;
    if (current.role === 'staff' && role === 'owner') {
      if (!pin) return false;
      const valid = await authService.verifyOwnerPin(pin);
      if (!valid) return false;
    }
    const profile = await authService.setRole(role);
    if (profile) set({ profile });
    return Boolean(profile);
  },
  setStaffPin: async (pin) => {
    const profile = await authService.setStaffPin(pin);
    if (profile) set({ profile });
  },
}));
