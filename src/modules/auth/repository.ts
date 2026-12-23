import { db } from '@/shared/db/database';
import type { AuthProfile } from './types';

const AUTH_KEY = 'auth_profile';

export const authRepository = {
  async getProfile(): Promise<AuthProfile | null> {
    const row = await db.settings.get(AUTH_KEY);
    return (row?.value as AuthProfile | undefined) ?? null;
  },
  async saveProfile(profile: AuthProfile): Promise<void> {
    await db.settings.put({ key: AUTH_KEY, value: profile });
  },
};
