import { useState } from 'react';
import { Plus, Truck } from 'lucide-react';
import { ledgerService, type EntityBalances } from '@/modules/ledger';
import { supplierService, type Supplier } from '@/modules/suppliers';
import { formatCurrency } from '@/shared/lib/format';
import type { PaymentMethod, UserRole } from '@/shared/types/common';
import { Button, Card, EmptyState, Input, Modal, Select, useToast } from '@/shared/ui/primitives';
import { inventoryService } from '../service';
import type { Product } from '../types';

export function StockInForm({
  products,
  suppliers,
  onDataChanged,
}: {
  products: Product[];
  suppliers: Supplier[];
  onDataChanged: () => void;
}) {
  const [inProdId, setInProdId] = useState('');
  const [inQty, setInQty] = useState('');
  const [inCost, setInCost] = useState('');
  const [inSuppId, setInSuppId] = useState('');
  const [inMethod, setInMethod] = useState<PaymentMethod>('cash');
  const { showToast } = useToast();

  const handleStockIn = async (e: React.FormEvent) => {
    e.preventDefault();
    const product = products.find((p) => p.id === inProdId);
    if (!product) {
      showToast('Mahsulot tanlang', 'error');
      return;
    }
    try {
      await inventoryService.stockIn({
        supplierId: inSuppId || undefined,
        items: [{ productId: product.id, quantity: Number(inQty), unitCost: Number(inCost) }],
        currency: product.currency,
        paymentMethod: inMethod,
      });
      setInQty('');
      setInCost('');
      showToast('Kirim muvaffaqiyatli yozildi', 'success');
      onDataChanged();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Xatolik', 'error');
    }
  };

  return (
    <Card>
      <form className="space-y-3" onSubmit={(e) => void handleStockIn(e)}>
        <h3 className="font-semibold">Tovar kirim qilish</h3>
        <Select label="Mahsulot" value={inProdId} onChange={(e) => setInProdId(e.target.value)} required>
          <option value="">Tanlang...</option>
          {products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({p.stockQty} {p.unit})
            </option>
          ))}
        </Select>
        <div className="grid grid-cols-2 gap-2.5">
          <Input label="Miqdor" type="number" step="any" value={inQty} onChange={(e) => setInQty(e.target.value)} required />
          <Input label="Kirim narxi" type="number" step="any" value={inCost} onChange={(e) => setInCost(e.target.value)} required />
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <Select label="To'lov usuli" value={inMethod} onChange={(e) => setInMethod(e.target.value as PaymentMethod)}>
            <option value="cash">Naqd</option>
            <option value="card">Karta</option>
            <option value="debt">Nasiya (firmadan qarz)</option>
          </Select>
          <Select label="Yetkazib beruvchi" value={inSuppId} onChange={(e) => setInSuppId(e.target.value)}>
            <option value="">Ixtiyoriy</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </div>
        <Button type="submit" className="w-full">
          Omborga kirim qilish
        </Button>
      </form>
    </Card>
  );
}

export function SuppliersTab({
  suppliers,
  suppBalances,
  role,
  onDataChanged,
}: {
  suppliers: Supplier[];
  suppBalances: Map<string, EntityBalances>;
  role: UserRole;
  onDataChanged: () => void;
}) {
  const [addSuppOpen, setAddSuppOpen] = useState(false);
  const [sName, setSName] = useState('');
  const [sPhone, setSPhone] = useState('');
  const { showToast } = useToast();

  const handleCreateSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await supplierService.create({ name: sName, phone: sPhone || undefined });
      setSName('');
      setSPhone('');
      setAddSuppOpen(false);
      showToast("Yetkazib beruvchi qo'shildi", 'success');
      onDataChanged();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Xatolik', 'error');
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">Yetkazib beruvchilar ({suppliers.length})</h3>
        {role === 'owner' && (
          <Button size="sm" onClick={() => setAddSuppOpen(true)}>
            <Plus className="h-4 w-4" />
            Firma
          </Button>
        )}
      </div>
      {suppliers.length === 0 ? (
        <EmptyState
          icon={<Truck className="h-6 w-6" />}
          title="Firmalar yo'q"
          description="Optovik va yetkazib beruvchilarga qarzlarni bu yerda yuriting."
        />
      ) : (
        suppliers.map((s) => {
          const b = suppBalances.get(s.id) ?? { UZS: 0, USD: 0 };
          return (
            <Card key={s.id} className="flex items-center justify-between gap-2">
              <div>
                <p className="font-semibold">{s.name}</p>
                <p className="text-xs text-slate-500">{s.phone ?? 'Telefon yo‘q'}</p>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <div className="text-right">
                  <span className="block font-bold text-rose-600">{formatCurrency(b.UZS, 'UZS')}</span>
                  {b.USD > 0 && (
                    <span className="block text-xs font-semibold text-rose-500">
                      {formatCurrency(b.USD, 'USD')}
                    </span>
                  )}
                </div>
                {role === 'owner' && b.UZS > 0 && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={async () => {
                      await ledgerService.recordPayment({
                        entityType: 'supplier',
                        entityId: s.id,
                        amount: b.UZS,
                        currency: 'UZS',
                        note: 'Firmaga qarz tolandi',
                      });
                      showToast("Firmaga to'lov yozildi", 'success');
                      onDataChanged();
                    }}
                  >
                    Yopish (UZS)
                  </Button>
                )}
                {role === 'owner' && b.USD > 0 && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={async () => {
                      await ledgerService.recordPayment({
                        entityType: 'supplier',
                        entityId: s.id,
                        amount: b.USD,
                        currency: 'USD',
                        note: 'Firmaga dollar qarzi tolandi',
                      });
                      showToast("Firmaga USD to'lov yozildi", 'success');
                      onDataChanged();
                    }}
                  >
                    Yopish ($)
                  </Button>
                )}
              </div>
            </Card>
          );
        })
      )}

      <Modal open={addSuppOpen} title="Yangi yetkazib beruvchi" onClose={() => setAddSuppOpen(false)}>
        <form className="space-y-3" onSubmit={(e) => void handleCreateSupplier(e)}>
          <Input label="Firma / Ism" value={sName} onChange={(e) => setSName(e.target.value)} required />
          <Input label="Telefon" value={sPhone} onChange={(e) => setSPhone(e.target.value)} />
          <Button type="submit" className="w-full">
            Saqlash
          </Button>
        </form>
      </Modal>
    </div>
  );
}
