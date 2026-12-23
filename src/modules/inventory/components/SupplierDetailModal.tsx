import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { ledgerService, type EntityBalances, type Transaction } from '@/modules/ledger';
import { useSettingsStore } from '@/modules/settings';
import type { Supplier } from '@/modules/suppliers';
import { formatCurrency, formatShortDate } from '@/shared/lib/format';
import type { Currency, UserRole } from '@/shared/types/common';
import { Badge, Button, ConfirmCard, Input, Modal, Select, useToast } from '@/shared/ui/primitives';

export function SupplierDetailModal({
  supplier,
  balance,
  transactions,
  role,
  onClose,
  onReloadTransactions,
  onDataChanged,
}: {
  supplier: Supplier | null;
  balance: EntityBalances | null;
  transactions: Transaction[];
  role: UserRole;
  onClose: () => void;
  onReloadTransactions: (supplierId: string) => Promise<void>;
  onDataChanged: () => void;
}) {
  const [txType, setTxType] = useState<'debt' | 'payment'>('payment');
  const [txAmount, setTxAmount] = useState('');
  const [txCurrency, setTxCurrency] = useState<Currency>('UZS');
  const [txNote, setTxNote] = useState('');
  const [confirmMsg, setConfirmMsg] = useState<string | null>(null);
  const usdRate = useSettingsStore((s) => s.settings.usdRate);
  const { showToast } = useToast();

  const submitTx = async (confirmed = false) => {
    if (!supplier) return;
    try {
      const amount = Number(txAmount);
      const uzsEq = txCurrency === 'USD' ? amount * (usdRate || 12_850) : amount;
      if (!confirmed && uzsEq > 1_000_000) {
        setConfirmMsg(
          `${supplier.name} bilan ${formatCurrency(amount, txCurrency)} ${
            txType === 'debt' ? 'qarz' : "to'lov / avans"
          } yozilsinmi?`
        );
        return;
      }
      if (txType === 'debt') {
        await ledgerService.addDebt(
          {
            entityType: 'supplier',
            entityId: supplier.id,
            amount,
            currency: txCurrency,
            note: txNote || undefined,
          },
          role
        );
      } else {
        await ledgerService.recordPayment(
          {
            entityType: 'supplier',
            entityId: supplier.id,
            amount,
            currency: txCurrency,
            note: txNote || 'Firmaga tolov / avans',
          },
          role
        );
      }
      setConfirmMsg(null);
      setTxAmount('');
      setTxNote('');
      await onReloadTransactions(supplier.id);
      showToast(txType === 'debt' ? 'Firmaga qarz yozildi' : "To'lov / avans yozildi", 'success');
      onDataChanged();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Xatolik', 'error');
    }
  };

  const renderBalanceLine = (amount: number, cur: Currency) => {
    if (amount > 0) {
      return (
        <p className="text-base font-bold text-rose-600 dark:text-rose-400">
          Qarzim: {formatCurrency(amount, cur)}
        </p>
      );
    }
    if (amount < 0) {
      return (
        <p className="text-base font-bold text-emerald-600 dark:text-emerald-400">
          Avans / Haqqim: {formatCurrency(Math.abs(amount), cur)}
        </p>
      );
    }
    return <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">0 ({cur})</p>;
  };

  return (
    <Modal open={Boolean(supplier)} title={supplier?.name ?? ''} onClose={onClose}>
      {supplier && balance && (
        <div className="space-y-4">
          <div className="space-y-1 rounded-2xl bg-slate-100 p-3 dark:bg-slate-800">
            <p className="text-xs text-slate-500">Joriy hisob-kitob</p>
            {renderBalanceLine(balance.UZS, 'UZS')}
            {balance.USD !== 0 && renderBalanceLine(balance.USD, 'USD')}
          </div>

          {role === 'owner' && (
            <form
              className="space-y-2.5 rounded-2xl border border-slate-200 p-3 dark:border-slate-700"
              onSubmit={(e) => {
                e.preventDefault();
                void submitTx(false);
              }}
            >
              <div className="grid grid-cols-2 gap-2">
                <Select value={txType} onChange={(e) => setTxType(e.target.value as 'debt' | 'payment')}>
                  <option value="payment">To'lov / Avans (-)</option>
                  <option value="debt">Qarzim (+)</option>
                </Select>
                <Select value={txCurrency} onChange={(e) => setTxCurrency(e.target.value as Currency)}>
                  <option value="UZS">UZS</option>
                  <option value="USD">USD</option>
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Input
                  type="number"
                  step="any"
                  placeholder="Summa"
                  value={txAmount}
                  onChange={(e) => setTxAmount(e.target.value)}
                  required
                />
                <Input
                  placeholder="Izoh (masalan: oldindan avans)"
                  value={txNote}
                  onChange={(e) => setTxNote(e.target.value)}
                />
              </div>
              <Button type="submit" className="w-full" size="sm">
                {txType === 'debt' ? 'Qarz yozish' : "To'lov / Avans yozish"}
              </Button>
            </form>
          )}

          {confirmMsg && (
            <ConfirmCard
              title="Katta summa"
              message={confirmMsg}
              tone="warning"
              onConfirm={() => void submitTx(true)}
              onCancel={() => setConfirmMsg(null)}
            />
          )}

          <div className="space-y-2">
            <h4 className="text-sm font-semibold">Sverka tarixi</h4>
            {transactions.length === 0 ? (
              <p className="py-3 text-center text-xs text-slate-500">Hozircha yozuvlar yo'q</p>
            ) : (
              transactions.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-800"
                >
                  <div>
                    <div className="flex items-center gap-1.5 font-medium">
                      <Badge tone={t.type === 'debt' ? 'danger' : t.type === 'payment' ? 'success' : 'neutral'}>
                        {t.type === 'debt' ? 'Qarzim' : t.type === 'payment' ? "To'lov/Avans" : 'Tuzatish'}
                      </Badge>
                      <span>{formatCurrency(t.amount, t.currency)}</span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {formatShortDate(t.createdAt)} {t.note ? `· ${t.note}` : ''}
                    </p>
                  </div>
                  {role === 'owner' && (
                    <button
                      type="button"
                      aria-label="Operatsiyani o'chirish"
                      onClick={async () => {
                        await ledgerService.softDelete(t.id, role);
                        await onReloadTransactions(supplier.id);
                        onDataChanged();
                      }}
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
