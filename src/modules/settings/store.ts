import { create } from 'zustand';
import { db } from '@/shared/db/database';
import { DEFAULT_SETTINGS, type AppSettings, type ThemeMode } from './types';

const SETTINGS_KEY = 'app_settings';

interface SettingsState {
  settings: AppSettings;
  loaded: boolean;
  load: () => Promise<void>;
  update: (patch: Partial<AppSettings>) => Promise<void>;
}

let themeCleanup: (() => void) | null = null;

function applyTheme(theme: ThemeMode) {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  themeCleanup?.();
  themeCleanup = null;

  if (theme === 'system') {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const sync = () => document.documentElement.classList.toggle('dark', mq.matches);
    sync();
    mq.addEventListener('change', sync);
    themeCleanup = () => mq.removeEventListener('change', sync);
    return;
  }
  document.documentElement.classList.toggle('dark', theme === 'dark');
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  settings: DEFAULT_SETTINGS,
  loaded: false,
  load: async () => {
    const row = await db.settings.get(SETTINGS_KEY);
    const merged = { ...DEFAULT_SETTINGS, ...(row?.value as Partial<AppSettings> | undefined) };
    applyTheme(merged.theme);
    set({ settings: merged, loaded: true });
  },
  update: async (patch) => {
    const next = { ...get().settings, ...patch };
    applyTheme(next.theme);
    await db.settings.put({ key: SETTINGS_KEY, value: next });
    set({ settings: next });
  },
}));
