import { useEffect } from 'react';
import { BarChart3, Home, Lock, Package, Settings, ShoppingBag, Users, X } from 'lucide-react';
import { localize, type ScriptMode } from '@/shared/lib/i18n';
import type { UserRole } from '@/shared/types/common';

export type AppTabKey = 'dashboard' | 'pos' | 'customers' | 'inventory' | 'reports' | 'settings';

const DRAWER_ITEMS: Array<{ key: AppTabKey; label: string; icon: typeof Home; ownerOnly?: boolean }> = [
  { key: 'dashboard', label: 'Asosiy', icon: Home },
  { key: 'pos', label: 'Savdo', icon: ShoppingBag },
  { key: 'customers', label: 'Mijozlar', icon: Users },
  { key: 'inventory', label: 'Ombor', icon: Package },
  { key: 'reports', label: 'Hisobotlar', icon: BarChart3, ownerOnly: true },
  { key: 'settings', label: 'Sozlamalar', icon: Settings },
];

export function AppDrawer({
  open,
  activeTab,
  shopName,
  role,
  script,
  onSelect,
  onClose,
  onLock,
}: {
  open: boolean;
  activeTab: AppTabKey;
  shopName: string;
  role: UserRole;
  script: ScriptMode;
  onSelect: (tab: AppTabKey) => void;
  onClose: () => void;
  onLock: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;
  const L = (text: string) => localize(text, script);

  return (
    <div className="fixed inset-0 z-50 flex">
      <div className="fixed inset-0 bg-slate-950/50" onClick={onClose} aria-hidden="true" />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={L('Menyu')}
        className="relative z-10 flex h-full w-72 max-w-[80vw] flex-col bg-white p-4 shadow-2xl dark:bg-slate-900"
      >
        <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
          <div className="min-w-0">
            <h2 className="truncate text-base font-bold">{shopName}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {role === 'staff' ? L('Sotuvchi rejimi') : L("Do'kon egasi")}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={L('Yopish')}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-1">
          {DRAWER_ITEMS.filter((item) => !item.ownerOnly || role === 'owner').map(
            ({ key, label, icon: Icon }) => {
              const active = activeTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    onSelect(key);
                    onClose();
                  }}
                  className={`flex min-h-[46px] w-full items-center gap-3 rounded-xl px-3.5 text-sm font-medium transition-colors ${
                    active
                      ? 'bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300'
                      : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  <span>{L(label)}</span>
                </button>
              );
            }
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            onClose();
            onLock();
          }}
          className="mt-3 flex min-h-[46px] w-full items-center gap-3 rounded-xl border border-rose-200 px-3.5 text-sm font-medium text-rose-600 hover:bg-rose-50 dark:border-rose-900/60 dark:hover:bg-rose-950/30"
        >
          <Lock className="h-5 w-5" aria-hidden="true" />
          <span>{L('Ilovani qulflash (PIN)')}</span>
        </button>
      </aside>
    </div>
  );
}
