import { useEffect, useState } from 'react';
import { BarChart3, Home, Package, ShoppingBag, Users, Wifi, WifiOff } from 'lucide-react';
import { AiAgentSheet } from '@/modules/ai-agent';
import { AuthGate, useAuthStore } from '@/modules/auth';
import { CustomersView } from '@/modules/customers';
import { InventoryView } from '@/modules/inventory';
import { DashboardView } from '@/modules/reports';
import { PosView } from '@/modules/sales';
import { ReportsSettingsView, useSettingsStore } from '@/modules/settings';
import { flushSyncQueue } from '@/shared/db/sync-queue';
import { localize } from '@/shared/lib/i18n';
import { ToastProvider } from '@/shared/ui/primitives';

type TabKey = 'dashboard' | 'pos' | 'customers' | 'inventory' | 'reports';

const TABS: Array<{ key: TabKey; label: string; icon: typeof Home }> = [
  { key: 'dashboard', label: 'Asosiy', icon: Home },
  { key: 'pos', label: 'Savdo', icon: ShoppingBag },
  { key: 'customers', label: 'Mijozlar', icon: Users },
  { key: 'inventory', label: 'Ombor', icon: Package },
  { key: 'reports', label: 'Hisobot', icon: BarChart3 },
];

function MainShell() {
  const { profile, initialized, locked, loading, load: loadAuth, lock } = useAuthStore();
  const { settings, load: loadSettings } = useSettingsStore();
  const [tab, setTab] = useState<TabKey>('dashboard');
  const [refreshKey, setRefreshKey] = useState(0);
  const [online, setOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);

  useEffect(() => {
    void Promise.all([loadAuth(), loadSettings()]);
  }, [loadAuth, loadSettings]);

  useEffect(() => {
    const syncBase =
      (import.meta.env.VITE_API_BASE_URL || '').trim() ||
      settings.aiProxyUrl.replace(/\/api\/ai-agent\/?$/, '');
    const trySync = () => {
      void flushSyncQueue(syncBase).catch(() => {});
    };
    const onOnline = () => {
      setOnline(true);
      trySync();
    };
    const onOffline = () => setOnline(false);
    trySync();
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [settings.aiProxyUrl, refreshKey]);

  useEffect(() => {
    if (!initialized || locked || settings.autoLockMinutes <= 0) return;
    let timer = setTimeout(lock, settings.autoLockMinutes * 60_000);
    const reset = () => {
      clearTimeout(timer);
      timer = setTimeout(lock, settings.autoLockMinutes * 60_000);
    };
    window.addEventListener('pointerdown', reset);
    window.addEventListener('keydown', reset);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pointerdown', reset);
      window.removeEventListener('keydown', reset);
    };
  }, [initialized, locked, settings.autoLockMinutes, lock]);

  if (loading) {
    return (
      <main
        role="status"
        className="flex min-h-screen items-center justify-center text-sm text-slate-500"
      >
        Yuklanmoqda...
      </main>
    );
  }

  if (!initialized || locked) {
    return <AuthGate />;
  }

  const refresh = () => setRefreshKey((k) => k + 1);
  const L = (text: string) => localize(text, settings.script);

  return (
    <div className="mx-auto flex min-h-screen max-w-xl flex-col pb-24">
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
        <div>
          <h1 className="text-base font-bold">{profile?.shopName ?? settings.shopName}</h1>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {profile?.role === 'staff' ? L('Sotuvchi rejimi') : L("Do'kon egasi")}
          </p>
        </div>
        <div
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${
            online
              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
              : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
          }`}
        >
          {online ? (
            <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {online ? L('Onlayn') : L('Oflayn')}
        </div>
      </header>

      <main className="flex-1 p-4">
        {tab === 'dashboard' && (
          <DashboardView
            refreshKey={refreshKey}
            onNavigate={(next) => setTab(next as TabKey)}
            onDataChanged={refresh}
          />
        )}
        {tab === 'pos' && <PosView refreshKey={refreshKey} onDataChanged={refresh} />}
        {tab === 'customers' && <CustomersView refreshKey={refreshKey} onDataChanged={refresh} />}
        {tab === 'inventory' && <InventoryView refreshKey={refreshKey} onDataChanged={refresh} />}
        {tab === 'reports' && <ReportsSettingsView onDataChanged={refresh} />}
      </main>

      <AiAgentSheet
        onDataChanged={refresh}
        onNavigate={(next) => {
          if (TABS.some((t) => t.key === next)) setTab(next as TabKey);
        }}
      />

      <nav className="fixed inset-x-0 bottom-0 z-30 mx-auto grid max-w-xl grid-cols-5 border-t border-slate-200 bg-white/95 pb-safe backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
        {TABS.map(({ key, label, icon: Icon }) => {
          const active = tab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`flex min-h-[58px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                active
                  ? 'text-teal-700 dark:text-teal-400'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
              }`}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              <span>{L(label)}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}

export function App() {
  return (
    <ToastProvider>
      <MainShell />
    </ToastProvider>
  );
}
