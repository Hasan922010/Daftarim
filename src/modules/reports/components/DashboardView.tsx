import { useEffect, useState } from 'react';
import { AlertTriangle, History, Package, RotateCcw, TrendingUp, Wallet } from 'lucide-react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAuthStore } from '@/modules/auth';
import { undoManager } from '@/modules/ledger';
import { useSettingsStore } from '@/modules/settings';
import { formatCurrency } from '@/shared/lib/format';
import { localize } from '@/shared/lib/i18n';
import { Badge, Button, Card, useToast } from '@/shared/ui/primitives';
import { analyticsService, type DashboardSummary } from '../analytics.service';
import { HistoryModal } from './HistoryModal';

export function DashboardView({
  refreshKey,
  onNavigate,
  onDataChanged,
}: {
  refreshKey: number;
  onNavigate: (tab: string) => void;
  onDataChanged: () => void;
}) {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const role = useAuthStore((s) => s.profile?.role ?? 'owner');
  const script = useSettingsStore((s) => s.settings.script);
  const { showToast } = useToast();
  const L = (text: string) => localize(text, script);

  useEffect(() => {
    void analyticsService.getDashboardSummary().then(setSummary);
  }, [refreshKey]);

  const handleUndo = async () => {
    const res = await undoManager.undoLastAction();
    showToast(res.summary, res.undone ? 'success' : 'info');
    if (res.undone) onDataChanged();
  };

  if (!summary) {
    return <div className="p-4 text-sm text-slate-500">{L('Yuklanmoqda...')}</div>;
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold">{L('Umumiy holat')}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {L('Bugungi savdo va qarzlar xulosasi')}
          </p>
        </div>
        {role === 'owner' && (
          <div className="flex gap-1.5">
            <Button size="sm" variant="secondary" onClick={() => setHistoryOpen(true)}>
              <History className="h-4 w-4" aria-hidden="true" />
              {L('Tarix')}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => void handleUndo()}>
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              {L('Undo')}
            </Button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Card className="bg-gradient-to-br from-teal-700 to-teal-800 text-white border-0">
          <div className="flex items-center gap-1.5 text-xs text-teal-100">
            <TrendingUp className="h-4 w-4" />
            <span>{L('Bugungi savdo')}</span>
          </div>
          <p className="mt-1.5 text-lg font-bold">{formatCurrency(summary.todaySalesUZS, 'UZS')}</p>
          {role === 'owner' && (
            <p className="text-xs text-teal-100">
              {L('Foyda')}: {formatCurrency(summary.todayProfitUZS, 'UZS')}
            </p>
          )}
        </Card>

        <Card>
          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <Wallet className="h-4 w-4 text-emerald-600" />
            <span>{L('Menga qarzlar')}</span>
          </div>
          <p className="mt-1.5 text-lg font-bold text-emerald-700 dark:text-emerald-400">
            {formatCurrency(summary.customerDebtUZS, 'UZS')}
          </p>
          {summary.customerDebtUSD > 0 && (
            <p className="text-xs font-medium text-emerald-600">
              + {formatCurrency(summary.customerDebtUSD, 'USD')}
            </p>
          )}
        </Card>

        <Card>
          <p className="text-xs text-slate-500 dark:text-slate-400">{L('Firmalarga qarzim')}</p>
          <p className="mt-1 text-base font-bold text-rose-600 dark:text-rose-400">
            {formatCurrency(summary.supplierDebtUZS, 'UZS')}
          </p>
          {summary.supplierDebtUSD > 0 && (
            <p className="text-xs text-rose-500">+ {formatCurrency(summary.supplierDebtUSD, 'USD')}</p>
          )}
          {(summary.supplierAdvanceUZS > 0 || summary.supplierAdvanceUSD > 0) && (
            <p className="mt-0.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
              {L('Avans')}: {formatCurrency(summary.supplierAdvanceUZS, 'UZS')}
              {summary.supplierAdvanceUSD > 0 ? ` + ${formatCurrency(summary.supplierAdvanceUSD, 'USD')}` : ''}
            </p>
          )}
        </Card>

        <Card>
          <p className="text-xs text-slate-500 dark:text-slate-400">{L('Sof balans (UZS)')}</p>
          <p className="mt-1 text-base font-bold">{formatCurrency(summary.netBalanceUZS, 'UZS')}</p>
          {summary.netBalanceUSD !== 0 && (
            <p className="text-xs text-slate-500">{formatCurrency(summary.netBalanceUSD, 'USD')}</p>
          )}
        </Card>
      </div>

      {(summary.overdueCount > 0 || summary.lowStockCount > 0) && (
        <div className="flex flex-wrap gap-2">
          {summary.overdueCount > 0 && (
            <button type="button" onClick={() => onNavigate('customers')}>
              <Badge tone="danger">
                <AlertTriangle className="mr-1 h-3.5 w-3.5" />
                {summary.overdueCount} {L("ta muddati o'tgan qarz")}
              </Badge>
            </button>
          )}
          {summary.lowStockCount > 0 && (
            <button type="button" onClick={() => onNavigate('inventory')}>
              <Badge tone="warning">
                <Package className="mr-1 h-3.5 w-3.5" />
                {summary.lowStockCount} {L('ta kam qolgan mahsulot')}
              </Badge>
            </button>
          )}
        </div>
      )}

      {role === 'owner' && (
        <Card>
          <h3 className="mb-3 text-sm font-semibold">{L('Oxirgi 7 kun: Savdo va Foyda (UZS)')}</h3>
          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={summary.dailyChart}>
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis hide />
                <Tooltip
                  formatter={(val: number) => formatCurrency(val, 'UZS')}
                  contentStyle={{ borderRadius: 12, fontSize: 12 }}
                />
                <Bar dataKey="salesUZS" name="Savdo" fill="#0f766e" radius={[6, 6, 0, 0]} />
                <Bar dataKey="profitUZS" name="Foyda" fill="#10b981" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}
      <HistoryModal open={historyOpen} refreshKey={refreshKey} onClose={() => setHistoryOpen(false)} />
    </div>
  );
}
