import type { ScriptMode } from '@/shared/lib/i18n';

export type ThemeMode = 'light' | 'dark';
export type ReminderTone = 'soft' | 'neutral' | 'strict';

export interface AppSettings {
  shopName: string;
  theme: ThemeMode;
  script: ScriptMode;
  usdRate: number;
  ttsEnabled: boolean;
  autoLockMinutes: number;
  reminderTone: ReminderTone;
  aiProxyUrl: string;
  geminiApiKey: string;
}

export const DEFAULT_SETTINGS: AppSettings = {
  shopName: 'Mening Do‘konim',
  theme: 'light',
  script: 'latn',
  usdRate: 12850,
  ttsEnabled: true,
  autoLockMinutes: 5,
  reminderTone: 'soft',
  aiProxyUrl: '',
  geminiApiKey: '',
};
