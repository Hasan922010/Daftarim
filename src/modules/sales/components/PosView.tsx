import { useEffect, useState } from 'react';
import { Minus, Plus, RotateCcw, Search, ShoppingCart, Trash2 } from 'lucide-react';
import { customerService, type Customer } from '@/modules/customers';
import { inventoryService, type Product } from '@/modules/inventory';
import { formatCurrency, formatDateTime } from '@/shared/lib/format';
import type { PaymentMethod } from '@/shared/types/common';
import { Badge, Button, Card, EmptyState, Input, Select, useToast } from '@/shared/ui/primitives';
import { salesService } from '../service';
import { useCartStore } from '../store';
import type { SaleRecord } from '../types';

export function PosView({
  refreshKey,
  onDataChanged,
}: {
  refreshKey: number;
  onDataChanged: () => void;
}) {
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [recentSales, setRecentSales] = useState<SaleRecord[]>([]);
  const [query, setQuery] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [dueDate, setDueDate] = useState('');
  const [receivedCash, setReceivedCash] = useState('');
  const [mixedCash, setMixedCash] = useState('');
  const [mixedCard, setMixedCard] = useState('');
  const [busy, setBusy] = useState(false);

  const { items, discount, currency, addProduct, setQty, removeItem, setDiscount, clear } =
    useCartStore();
  const { showToast } = useToast();

  useEffect(() => {
    void Promise.all([
      inventoryService.listProducts(),
      customerService.list(),
      salesService.listRecent(10),
    ]).then(([p, c, s]) => {
      setProducts(p);
      setCustomers(c);
      setRecentSales(s);
    });
  }, [refreshKey]);

  const subtotal = items.reduce((sum, i) => sum + i.quantity * i.unitPrice, 0);
  const totalAmount = Math.max(0, subtotal - discount);
  const change =
    paymentMethod === 'cash' && Number(receivedCash) > totalAmount
      ? Number(receivedCash) - totalAmount
      : 0;

  const filteredProducts = products.filter((p) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return p.name.toLowerCase().includes(q) || p.barcode?.toLowerCase().includes(q);
  });

  const handleCompleteSale = async () => {
    if (items.length === 0) return;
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

      await salesService.completeSale({
        customerId: customerId || undefined,
        items: items.map((i) => ({
          productId: i.product.id,
          quantity: i.quantity,
          unitPrice: i.unitPrice,
        })),
        discount,
        currency,
        paymentMethod,
        paidCash,
        paidCard,
        debtAmount,
        dueDate: dueDate || undefined,
      });

      clear();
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
    <div className="space-y-4">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Mahsulot nomi yoki shtrix-kod..."
          className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white pl-10 pr-3.5 text-sm focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
        />
      </div>

      {filteredProducts.length === 0 ? (
        <EmptyState
          icon={<ShoppingCart className="h-6 w-6" />}
          title="Mahsulotlar topilmadi"
          description="Avval Ombor bo'limidan mahsulot qo'shing."
        />
      ) : (
        <div className="grid grid-cols-2 gap-2.5">
          {filteredProducts.slice(0, 12).map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                try {
                  addProduct(p);
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Xatolik', 'error');
                }
              }}
              className="flex min-h-[76px] flex-col justify-between rounded-2xl border border-slate-200 bg-white p-3 text-left transition-transform active:scale-[0.98] dark:border-slate-800 dark:bg-slate-900"
            >
              <span className="line-clamp-2 text-sm font-semibold">{p.name}</span>
              <div className="mt-1.5 flex items-center justify-between gap-1 text-xs">
                <span className="font-bold text-teal-700 dark:text-teal-400">
                  {formatCurrency(p.salePrice, p.currency)}
                </span>
                <span className={p.stockQty <= p.minStockQty ? 'text-rose-600' : 'text-slate-500'}>
                  {p.stockQty} {p.unit}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}

      {items.length > 0 && (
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
                    onClick={() => setQty(item.product.id, item.quantity - 1)}
                    className="flex h-9 w-9 items-center justify-center rounded-lg bg-white shadow-sm dark:bg-slate-700"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="w-7 text-center text-sm font-semibold">{item.quantity}</span>
                  <button
                    type="button"
                    onClick={() => setQty(item.product.id, item.quantity + 1)}
                    className="flex h-9 w-9 items-center justify-center rounded-lg bg-white shadow-sm dark:bg-slate-700"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeItem(item.product.id)}
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-rose-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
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

            <Input
              label="Chegirma"
              type="number"
              min="0"
              value={discount || ''}
              onChange={(e) => setDiscount(Number(e.target.value || 0))}
              placeholder="0"
            />
          </div>

          {(paymentMethod === 'debt' || paymentMethod === 'mixed') && (
            <div className="grid grid-cols-2 gap-2.5">
              <Select
                label="Mijoz"
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
              >
                <option value="">Tanlang...</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
              <Input
                label="Qaytarish muddati"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>
          )}

          {paymentMethod === 'cash' && (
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
          )}

          {paymentMethod === 'mixed' && (
            <div className="grid grid-cols-2 gap-2.5">
              <Input
                label="Naqd qismi"
                type="number"
                value={mixedCash}
                onChange={(e) => setMixedCash(e.target.value)}
              />
              <Input
                label="Karta qismi"
                type="number"
                value={mixedCard}
                onChange={(e) => setMixedCard(e.target.value)}
              />
            </div>
          )}

          <div className="flex items-center justify-between border-t border-slate-200 pt-3 dark:border-slate-800">
            <div>
              <p className="text-xs text-slate-500">Jami to'lov</p>
              <p className="text-xl font-bold">{formatCurrency(totalAmount, currency)}</p>
            </div>
            <Button size="lg" disabled={busy} onClick={() => void handleCompleteSale()}>
              {busy ? 'Saqlanmoqda...' : 'Sotuvni yakunlash'}
            </Button>
          </div>
        </Card>
      )}

      {recentSales.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-slate-600 dark:text-slate-400">Oxirgi sotuvlar</h3>
          {recentSales.slice(0, 5).map((s) => (
            <Card key={s.id} className="flex items-center justify-between gap-2 py-3">
              <div>
                <p className="text-sm font-medium">
                  {s.items.map((i) => `${i.productName} ×${i.quantity}`).join(', ')}
                </p>
                <p className="text-xs text-slate-500">
                  {formatDateTime(s.createdAt)} · {s.paymentMethod}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="text-right">
                  <p className="text-sm font-bold">{formatCurrency(s.totalAmount, s.currency)}</p>
                  {s.status === 'refunded' && <Badge tone="danger">Qaytarilgan</Badge>}
                </div>
                {s.status === 'completed' && (
                  <button
                    type="button"
                    title="Qaytarish"
                    onClick={async () => {
                      await salesService.refundSale(s.id);
                      showToast('Sotuv qaytarildi', 'info');
                      onDataChanged();
                    }}
                    className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <RotateCcw className="h-4 w-4" />
                  </button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
