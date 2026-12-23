import { useEffect, useState } from 'react';
import { Home, Menu, Package, ShoppingBag, Sparkles, Users, Wifi, WifiOff } from 'lucide-react';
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
import { AppDrawer, type AppTabKey } from './AppDrawer';

const VALID_TABS: AppTabKey[] = ['dashboard', 'pos', 'customers', 'inventory', 'reports', 'settings'];

function MainShell() {
  const { profile, initialized, locked, loading, load: loadAuth, lock } = useAuthStore();
  const { settings, load: loadSettings } = useSettingsStore();
  const [tab, setTab] = useState<AppTabKey>('dashboard');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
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

  const renderNavBtn = (key: AppTabKey, label: string, Icon: typeof Home) => {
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
  };

  return (
    <div className="mx-auto flex min-h-screen max-w-xl flex-col pb-24">
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white/95 px-3 py-2.5 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label={L('Menyuni ochish')}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
          <div>
            <h1 className="text-base font-bold leading-tight">{profile?.shopName ?? settings.shopName}</h1>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {profile?.role === 'staff' ? L('Sotuvchi rejimi') : L("Do'kon egasi")}
            </p>
          </div>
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

      <AppDrawer
        open={drawerOpen}
        activeTab={tab}
        shopName={profile?.shopName ?? settings.shopName}
        role={profile?.role ?? 'owner'}
        script={settings.script}
        onSelect={(next) => setTab(next)}
        onClose={() => setDrawerOpen(false)}
        onLock={lock}
      />

      <main className="flex-1 p-4">
        {tab === 'dashboard' && (
          <DashboardView
            refreshKey={refreshKey}
            onNavigate={(next) => {
              if (VALID_TABS.includes(next as AppTabKey)) setTab(next as AppTabKey);
            }}
            onDataChanged={refresh}
          />
        )}
        {tab === 'pos' && <PosView refreshKey={refreshKey} onDataChanged={refresh} />}
        {tab === 'customers' && <CustomersView refreshKey={refreshKey} onDataChanged={refresh} />}
        {tab === 'inventory' && <InventoryView refreshKey={refreshKey} onDataChanged={refresh} />}
        {tab === 'reports' && <ReportsSettingsView section="reports" onDataChanged={refresh} />}
        {tab === 'settings' && <ReportsSettingsView section="settings" onDataChanged={refresh} />}
      </main>

      <AiAgentSheet
        externalOpen={aiOpen}
        onExternalOpenChange={setAiOpen}
        hideFab
        onDataChanged={refresh}
        onNavigate={(next) => {
          if (VALID_TABS.includes(next as AppTabKey)) setTab(next as AppTabKey);
        }}
      />

      <nav className="fixed inset-x-0 bottom-0 z-30 mx-auto grid max-w-xl grid-cols-5 items-center border-t border-slate-200 bg-white/95 pb-safe backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
        {renderNavBtn('dashboard', 'Asosiy', Home)}
        {renderNavBtn('pos', 'Savdo', ShoppingBag)}
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => setAiOpen(true)}
            aria-label={L('AI Agentni ochish')}
            className="-mt-5 flex h-14 w-14 items-center justify-center rounded-full bg-teal-700 text-white shadow-lg shadow-teal-900/30 ring-4 ring-white transition-transform hover:scale-105 active:scale-95 dark:ring-slate-900"
          >
            <Sparkles className="h-6 w-6" aria-hidden="true" />
          </button>
        </div>
        {renderNavBtn('customers', 'Mijozlar', Users)}
        {renderNavBtn('inventory', 'Ombor', Package)}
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
