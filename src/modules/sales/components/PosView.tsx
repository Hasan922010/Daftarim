import { useEffect, useState } from 'react';
import { RotateCcw, Search, ShoppingCart } from 'lucide-react';
import { useAuthStore } from '@/modules/auth';
import { customerService, type Customer } from '@/modules/customers';
import { inventoryService, type Product } from '@/modules/inventory';
import { formatCurrency, formatDateTime } from '@/shared/lib/format';
import type { PaymentMethod } from '@/shared/types/common';
import { Badge, Card, ConfirmCard, EmptyState, Modal, useToast } from '@/shared/ui/primitives';
import { salesService } from '../service';
import { useCartStore } from '../store';
import type { SaleRecord } from '../types';
import { CartPanel } from './CartPanel';

const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  cash: 'Naqd',
  card: 'Karta',
  debt: 'Nasiya',
  mixed: 'Aralash',
};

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
  const [showAll, setShowAll] = useState(false);
  const [refundTarget, setRefundTarget] = useState<SaleRecord | null>(null);

  const role = useAuthStore((s) => s.profile?.role ?? 'owner');
  const { items, currency, discount, addProduct } = useCartStore();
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

  const filteredProducts = products.filter((p) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return p.name.toLowerCase().includes(q) || p.barcode?.toLowerCase().includes(q);
  });

  const visibleProducts = showAll || query.trim() ? filteredProducts : filteredProducts.slice(0, 12);
  const qtyByProductId = new Map(items.map((i) => [i.product.id, i.quantity]));
  const cartTotal = Math.max(
    0,
    items.reduce((sum, i) => sum + i.quantity * i.unitPrice, 0) - (role === 'owner' ? discount : 0)
  );

  const scrollToCart = () => {
    document.getElementById('pos-cart-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className={`space-y-4 ${items.length > 0 ? 'pb-16' : ''}`}>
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
        <>
          <div className="grid grid-cols-2 gap-2.5">
            {visibleProducts.map((p) => {
              const inCartQty = qtyByProductId.get(p.id);
              return (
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
                  className={`relative flex min-h-[76px] flex-col justify-between rounded-2xl border bg-white p-3 text-left transition-transform active:scale-[0.98] dark:bg-slate-900 ${
                    inCartQty
                      ? 'border-teal-600 ring-1 ring-teal-500/30 dark:border-teal-500'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  {inCartQty && (
                    <span className="absolute right-2 top-2 rounded-full bg-teal-700 px-2 py-0.5 text-[11px] font-bold text-white">
                      ×{inCartQty}
                    </span>
                  )}
                  <span className="line-clamp-2 pr-8 text-sm font-semibold">{p.name}</span>
                  <div className="mt-1.5 flex items-center justify-between gap-1 text-xs">
                    <span className="font-bold text-teal-700 dark:text-teal-400">
                      {formatCurrency(p.salePrice, p.currency)}
                    </span>
                    <span className={p.stockQty <= p.minStockQty ? 'text-rose-600' : 'text-slate-500'}>
                      {p.stockQty} {p.unit}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
          {!query.trim() && filteredProducts.length > 12 && (
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              className="mx-auto block text-xs font-medium text-teal-700 hover:underline dark:text-teal-400"
            >
              {showAll
                ? 'Kamroq ko‘rsatish (12 ta)'
                : `Hammasini ko‘rsatish (${filteredProducts.length} ta)`}
            </button>
          )}
        </>
      )}

      <div id="pos-cart-panel">
        <CartPanel customers={customers} role={role} onDataChanged={onDataChanged} />
      </div>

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
                  {formatDateTime(s.createdAt)} · {PAYMENT_LABELS[s.paymentMethod] ?? s.paymentMethod}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="text-right">
                  <p className="text-sm font-bold">{formatCurrency(s.totalAmount, s.currency)}</p>
                  {s.status === 'refunded' && <Badge tone="danger">Qaytarilgan</Badge>}
                </div>
                {role === 'owner' && s.status === 'completed' && (
                  <button
                    type="button"
                    aria-label="Sotuvni qaytarish"
                    title="Qaytarish"
                    onClick={() => setRefundTarget(s)}
                    className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      {items.length > 0 && (
        <div className="fixed inset-x-0 bottom-[74px] z-20 mx-auto max-w-xl px-4">
          <button
            type="button"
            onClick={scrollToCart}
            className="flex min-h-[48px] w-full items-center justify-between rounded-2xl bg-teal-700 px-4 text-sm font-semibold text-white shadow-lg shadow-teal-900/30 active:scale-[0.99]"
          >
            <span className="inline-flex items-center gap-2">
              <ShoppingCart className="h-4 w-4" aria-hidden="true" />
              Savat: {items.length} ta
            </span>
            <span>{formatCurrency(cartTotal, currency)} →</span>
          </button>
        </div>
      )}

      <Modal open={Boolean(refundTarget)} title="Sotuvni qaytarish" onClose={() => setRefundTarget(null)}>
        {refundTarget && (
          <ConfirmCard
            title="Sotuv bekor qilinsinmi?"
            message={`${formatCurrency(refundTarget.totalAmount, refundTarget.currency)} lik sotuv qaytariladi va tovarlar omborga qaytadi.`}
            confirmLabel="Ha, qaytarish"
            tone="danger"
            onCancel={() => setRefundTarget(null)}
            onConfirm={async () => {
              const targetId = refundTarget.id;
              setRefundTarget(null);
              await salesService.refundSale(targetId);
              showToast('Sotuv qaytarildi', 'info');
              onDataChanged();
            }}
          />
        )}
      </Modal>
    </div>
  );
}
