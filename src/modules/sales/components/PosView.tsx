import { useEffect, useState } from 'react';
import { RotateCcw, Search, ShoppingCart } from 'lucide-react';
import { useAuthStore } from '@/modules/auth';
import { customerService, type Customer } from '@/modules/customers';
import { inventoryService, type Product } from '@/modules/inventory';
import { formatCurrency, formatDateTime } from '@/shared/lib/format';
import { Badge, Card, EmptyState, useToast } from '@/shared/ui/primitives';
import { salesService } from '../service';
import { useCartStore } from '../store';
import type { SaleRecord } from '../types';
import { CartPanel } from './CartPanel';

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

  const role = useAuthStore((s) => s.profile?.role ?? 'owner');
  const addProduct = useCartStore((s) => s.addProduct);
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
        <>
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
          {filteredProducts.length > 12 && (
            <p className="text-center text-xs text-slate-500">
              {filteredProducts.length} ta mahsulotdan 12 tasi ko'rsatildi — qolganlari uchun qidiruvdan foydalaning.
            </p>
          )}
        </>
      )}

      <CartPanel customers={customers} role={role} onDataChanged={onDataChanged} />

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
                {role === 'owner' && s.status === 'completed' && (
                  <button
                    type="button"
                    aria-label="Sotuvni qaytarish"
                    title="Qaytarish"
                    onClick={async () => {
                      await salesService.refundSale(s.id);
                      showToast('Sotuv qaytarildi', 'info');
                      onDataChanged();
                    }}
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
    </div>
  );
}
