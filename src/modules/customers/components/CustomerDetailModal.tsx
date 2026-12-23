import { useState } from 'react';
import { FileDown, MessageSquare, Trash2 } from 'lucide-react';
import { ledgerService, type EntityBalances, type Transaction } from '@/modules/ledger';
import { remindersService } from '@/modules/reminders';
import { exportCustomerSverkaPdf } from '@/modules/reports';
import { useSettingsStore } from '@/modules/settings';
import { formatCurrency, formatShortDate } from '@/shared/lib/format';
import type { Currency, UserRole } from '@/shared/types/common';
import { Button, ConfirmCard, Input, Modal, Select, useToast } from '@/shared/ui/primitives';
import type { Customer } from '../types';

export function CustomerDetailModal({
  customer,
  balance,
  transactions,
  role,
  onClose,
  onReloadTransactions,
  onDataChanged,
}: {
  customer: Customer | null;
  balance: EntityBalances | null;
  transactions: Transaction[];
  role: UserRole;
  onClose: () => void;
  onReloadTransactions: (customerId: string) => Promise<void>;
  onDataChanged: () => void;
}) {
  const [txType, setTxType] = useState<'debt' | 'payment'>('debt');
  const [txAmount, setTxAmount] = useState('');
  const [txCurrency, setTxCurrency] = useState<Currency>('UZS');
  const [txDueDate, setTxDueDate] = useState('');
  const [txNote, setTxNote] = useState('');
  const [confirmReason, setConfirmReason] = useState<{ title: string; message: string } | null>(null);
  const settings = useSettingsStore((s) => s.settings);
  const { showToast } = useToast();

  const submitTx = async (confirmed = false) => {
    if (!customer) return;
    try {
      const amount = Number(txAmount);
      if (txType === 'debt') {
        const uzsEq = txCurrency === 'USD' ? amount * (settings.usdRate || 12_850) : amount;
        const limit = txCurrency === 'UZS' ? customer.creditLimitUZS : customer.creditLimitUSD;
        const curBal = balance ? balance[txCurrency] : 0;
        const overLimit = limit !== undefined && limit > 0 && curBal + amount > limit;
        if (!confirmed && (overLimit || uzsEq > 1_000_000)) {
          setConfirmReason({
            title: overLimit ? 'Kredit limiti ogohlantirishi' : 'Katta qarzni tasdiqlash',
            message: `${customer.name} ga ${formatCurrency(amount, txCurrency)} nasiya yozilsinmi?`,
          });
          return;
        }
        await ledgerService.addDebt(
          {
            entityType: 'customer',
            entityId: customer.id,
            amount,
            currency: txCurrency,
            dueDate: txDueDate || undefined,
            note: txNote || undefined,
          },
          role
        );
      } else {
        await ledgerService.recordPayment(
          {
            entityType: 'customer',
            entityId: customer.id,
            amount,
            currency: txCurrency,
            note: txNote || undefined,
          },
          role
        );
      }
      setConfirmReason(null);
      setTxAmount('');
      setTxNote('');
      await onReloadTransactions(customer.id);
      showToast(txType === 'debt' ? 'Nasiya yozildi' : "To'lov qabul qilindi", 'success');
      onDataChanged();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Xatolik', 'error');
    }
  };

  const handleTxSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitTx(false);
  };

  return (
    <Modal open={Boolean(customer)} title={customer?.name ?? ''} onClose={onClose}>
      {customer && balance && (
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-2xl bg-slate-100 p-3 dark:bg-slate-800">
            <div>
              <p className="text-xs text-slate-500">Joriy qarz</p>
              <p className="text-lg font-bold">{formatCurrency(balance.UZS, 'UZS')}</p>
              {balance.USD !== 0 && (
                <p className="text-sm font-semibold">{formatCurrency(balance.USD, 'USD')}</p>
              )}
            </div>
            <div className="flex gap-1.5">
              {role === 'owner' && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={async () => {
                    const file = await exportCustomerSverkaPdf(
                      settings.shopName,
                      customer,
                      transactions,
                      balance.UZS,
                      balance.USD
                    );
                    showToast(`Saqlandi: ${file}`, 'success');
                  }}
                >
                  <FileDown className="h-4 w-4" />
                  PDF
                </Button>
              )}
              <a
                href={remindersService.getTelegramUrl(
                  remindersService.buildMessage({
                    customerName: customer.name,
                    shopName: settings.shopName,
                    amount: balance.UZS <= 0 && balance.USD > 0 ? balance.USD : Math.max(0, balance.UZS),
                    currency: balance.UZS <= 0 && balance.USD > 0 ? 'USD' : 'UZS',
                    dueDate: balance.nextDueDate,
                    tone: settings.reminderTone,
                  })
                )}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-teal-700 px-3 text-sm font-medium text-white"
              >
                <MessageSquare className="h-4 w-4" />
                Eslatma
              </a>
            </div>
          </div>

          <form
            className="space-y-2.5 rounded-2xl border border-slate-200 p-3 dark:border-slate-700"
            onSubmit={(e) => void handleTxSubmit(e)}
          >
            <div className="grid grid-cols-2 gap-2">
              <Select value={txType} onChange={(e) => setTxType(e.target.value as 'debt' | 'payment')}>
                <option value="debt">Nasiya (+ qarz)</option>
                <option value="payment">To'lov (FIFO)</option>
              </Select>
              <Select value={txCurrency} onChange={(e) => setTxCurrency(e.target.value as Currency)}>
                <option value="UZS">UZS</option>
                <option value="USD">USD</option>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Input
                type="number"
                placeholder="Summa"
                value={txAmount}
                onChange={(e) => setTxAmount(e.target.value)}
                required
              />
              {txType === 'debt' ? (
                <Input type="date" value={txDueDate} onChange={(e) => setTxDueDate(e.target.value)} />
              ) : (
                <Input placeholder="Izoh" value={txNote} onChange={(e) => setTxNote(e.target.value)} />
              )}
            </div>
            <Button type="submit" className="w-full" size="sm">
              {txType === 'debt' ? 'Nasiya yozish' : "To'lovni kiritish"}
            </Button>
          </form>

          {confirmReason && (
            <ConfirmCard
              title={confirmReason.title}
              message={confirmReason.message}
              tone="warning"
              onConfirm={() => void submitTx(true)}
              onCancel={() => setConfirmReason(null)}
            />
          )}

          <div className="space-y-2">
            <h4 className="text-sm font-semibold">Sverka tarixi</h4>
            {transactions.map((t) => (
              <div
                key={t.id}
                className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-800"
              >
                <div>
                  <p className="font-medium">
                    {t.type === 'debt' ? 'Nasiya' : t.type === 'payment' ? "To'lov" : 'Tuzatish'} ·{' '}
                    {formatCurrency(t.amount, t.currency)}
                  </p>
                  <p className="text-xs text-slate-500">
                    {formatShortDate(t.createdAt)} {t.note ? `· ${t.note}` : ''}
                  </p>
                </div>
                {role === 'owner' && (
                  <button
                    type="button"
                    aria-label="Operatsiyani o'chirish"
                    onClick={async () => {
                      await ledgerService.softDelete(t.id, role);
                      await onReloadTransactions(customer.id);
                      onDataChanged();
                    }}
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </Modal>
  );
}
