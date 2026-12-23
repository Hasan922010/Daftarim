import { useState } from 'react';
import { Minus, Plus, Trash2 } from 'lucide-react';
import type { Customer } from '@/modules/customers';
import { formatCurrency } from '@/shared/lib/format';
import type { PaymentMethod, UserRole } from '@/shared/types/common';
import { Button, Card, Input, Select, useToast } from '@/shared/ui/primitives';
import { salesService } from '../service';
import { useCartStore } from '../store';

export function CartPanel({
  customers,
  role,
  onDataChanged,
}: {
  customers: Customer[];
  role: UserRole;
  onDataChanged: () => void;
}) {
  const [customerId, setCustomerId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [dueDate, setDueDate] = useState('');
  const [receivedCash, setReceivedCash] = useState('');
  const [mixedCash, setMixedCash] = useState('');
  const [mixedCard, setMixedCard] = useState('');
  const [busy, setBusy] = useState(false);

  const { items, discount, currency, setQty, removeItem, setDiscount, clear } = useCartStore();
  const { showToast } = useToast();

  if (items.length === 0) return null;

  const subtotal = items.reduce((sum, i) => sum + i.quantity * i.unitPrice, 0);
  const appliedDiscount = role === 'owner' ? discount : 0;
  const totalAmount = Math.max(0, subtotal - appliedDiscount);
  const change =
    paymentMethod === 'cash' && Number(receivedCash) > totalAmount
      ? Number(receivedCash) - totalAmount
      : 0;

  const mixedDebt =
    paymentMethod === 'mixed'
      ? Math.max(0, totalAmount - Number(mixedCash || 0) - Number(mixedCard || 0))
      : 0;
  const needsCustomer = (paymentMethod === 'debt' || mixedDebt > 0) && !customerId;

  const handleCompleteSale = async () => {
    if (needsCustomer) {
      showToast('Nasiya uchun mijozni tanlang', 'error');
      return;
    }
    setBusy(true);
    try {
      const paidCash =
        paymentMethod === 'cash'
          ? totalAmount
          : paymentMethod === 'mixed'
            ? Number(mixedCash || 0)
            : 0;
      const paidCard =
        paymentMethod === 'card'
          ? totalAmount
          : paymentMethod === 'mixed'
            ? Number(mixedCard || 0)
            : 0;
      const debtAmount =
        paymentMethod === 'debt'
          ? totalAmount
          : paymentMethod === 'mixed'
            ? Math.max(0, totalAmount - paidCash - paidCard)
            : 0;

      await salesService.completeSale(
        {
          customerId: customerId || undefined,
          items: items.map((i) => ({
            productId: i.product.id,
            quantity: i.quantity,
            unitPrice: i.unitPrice,
          })),
          discount: appliedDiscount,
          currency,
          paymentMethod,
          paidCash,
          paidCard,
          debtAmount,
          dueDate: dueDate || undefined,
        },
        role
      );

      clear();
      setCustomerId('');
      setDueDate('');
      setReceivedCash('');
      setMixedCash('');
      setMixedCard('');
      showToast('Sotuv muvaffaqiyatli yakunlandi', 'success');
      onDataChanged();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Sotuvda xatolik', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="space-y-3 border-teal-200 dark:border-teal-800">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">Savat ({items.length})</h3>
        <button type="button" onClick={clear} className="text-xs font-medium text-rose-600">
          Tozalash
        </button>
      </div>

      <div className="space-y-2">
        {items.map((item) => (
          <div
            key={item.product.id}
            className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800/60"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{item.product.name}</p>
              <p className="text-xs text-slate-500">
                {formatCurrency(item.unitPrice, currency)} × {item.quantity}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label={`${item.product.name} miqdorini kamaytirish`}
                onClick={() => setQty(item.product.id, item.quantity - 1)}
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-white shadow-sm dark:bg-slate-700"
              >
                <Minus className="h-4 w-4" aria-hidden="true" />
              </button>
              <input
                type="number"
                step="any"
                min="0"
                aria-label={`${item.product.name} miqdori`}
                value={item.quantity}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val)) setQty(item.product.id, val);
                }}
                className="h-9 w-12 rounded-lg border border-slate-300 bg-white text-center text-sm font-semibold dark:border-slate-600 dark:bg-slate-900"
              />
              <button
                type="button"
                aria-label={`${item.product.name} miqdorini ko'paytirish`}
                onClick={() => setQty(item.product.id, item.quantity + 1)}
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-white shadow-sm dark:bg-slate-700"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label={`${item.product.name} ni savatdan olib tashlash`}
                onClick={() => removeItem(item.product.id)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-rose-600"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className={`grid gap-2.5 ${role === 'owner' ? 'grid-cols-2' : 'grid-cols-1'}`}>
        <Select
          label="To'lov turi"
          value={paymentMethod}
          onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
        >
          <option value="cash">Naqd</option>
          <option value="card">Karta / Click</option>
          <option value="debt">Nasiya</option>
          <option value="mixed">Aralash</option>
        </Select>

        {role === 'owner' && (
          <Input
            label="Chegirma"
            type="number"
            min="0"
            value={discount || ''}
            onChange={(e) => setDiscount(Number(e.target.value || 0))}
            placeholder="0"
          />
        )}
      </div>

      {(paymentMethod === 'debt' || paymentMethod === 'mixed') && (
        <div className="grid grid-cols-2 gap-2.5">
          <Select label="Mijoz" value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
            <option value="">Tanlang...</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          <Input label="Qaytarish muddati" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </div>
      )}

      {paymentMethod === 'cash' && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 items-end gap-2.5">
            <Input
              label="Berilgan naqd"
              type="number"
              value={receivedCash}
              onChange={(e) => setReceivedCash(e.target.value)}
              placeholder={String(totalAmount)}
            />
            <div className="rounded-xl bg-slate-100 p-2.5 text-sm dark:bg-slate-800">
              <span className="text-xs text-slate-500">Qaytim (sdacha): </span>
              <span className="font-bold">{formatCurrency(change, currency)}</span>
            </div>
          </div>
          {currency === 'UZS' && (
            <div className="flex flex-wrap gap-1.5">
              {[totalAmount, 20000, 50000, 100000].map((amt, idx) => (
                <button
                  key={`${idx}-${amt}`}
                  type="button"
                  onClick={() => setReceivedCash(String(amt))}
                  className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
                >
                  {idx === 0 ? 'Aniq' : formatCurrency(amt, 'UZS')}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {paymentMethod === 'mixed' && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2.5">
            <Input label="Naqd qismi" type="number" value={mixedCash} onChange={(e) => setMixedCash(e.target.value)} />
            <Input label="Karta qismi" type="number" value={mixedCard} onChange={(e) => setMixedCard(e.target.value)} />
          </div>
          <p className={`text-xs font-medium ${mixedDebt > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
            Qarzga tushadi: {formatCurrency(mixedDebt, currency)}
          </p>
        </div>
      )}

      {needsCustomer && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
          Nasiya qismini yozish uchun yuqoridan mijozni tanlang.
        </p>
      )}

      <div className="flex items-center justify-between border-t border-slate-200 pt-3 dark:border-slate-800">
        <div>
          <p className="text-xs text-slate-500">Jami to'lov</p>
          <p className="text-xl font-bold">{formatCurrency(totalAmount, currency)}</p>
        </div>
        <Button size="lg" disabled={busy || needsCustomer} onClick={() => void handleCompleteSale()}>
          {busy ? 'Saqlanmoqda...' : 'Sotuvni yakunlash'}
        </Button>
      </div>
    </Card>
  );
}
