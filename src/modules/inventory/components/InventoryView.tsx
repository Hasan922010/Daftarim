import { useEffect, useState } from 'react';
import { Package, Plus } from 'lucide-react';
import { useAuthStore } from '@/modules/auth';
import { ledgerService, type EntityBalances } from '@/modules/ledger';
import { supplierService, type Supplier } from '@/modules/suppliers';
import { formatCurrency } from '@/shared/lib/format';
import type { Currency } from '@/shared/types/common';
import { Badge, Button, Card, EmptyState, Input, Modal, Select, useToast } from '@/shared/ui/primitives';
import { inventoryService } from '../service';
import type { Product, ProductUnit } from '../types';
import { StockInForm, SuppliersTab } from './StockInTab';

export function InventoryView({
  refreshKey,
  onDataChanged,
}: {
  refreshKey: number;
  onDataChanged: () => void;
}) {
  const [subTab, setSubTab] = useState<'stock' | 'stockin' | 'suppliers'>('stock');
  const [products, setProducts] = useState<Product[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [suppBalances, setSuppBalances] = useState<Map<string, EntityBalances>>(new Map());
  const [addProdOpen, setAddProdOpen] = useState(false);

  const [pName, setPName] = useState('');
  const [pUnit, setPUnit] = useState<ProductUnit>('dona');
  const [pCost, setPCost] = useState('');
  const [pSale, setPSale] = useState('');
  const [pQty, setPQty] = useState('');
  const [pCurrency, setPCurrency] = useState<Currency>('UZS');

  const role = useAuthStore((s) => s.profile?.role ?? 'owner');
  const { showToast } = useToast();

  useEffect(() => {
    void Promise.all([
      inventoryService.listProducts(),
      supplierService.list(),
      ledgerService.getAllBalancesMap('supplier'),
    ]).then(([p, s, b]) => {
      setProducts(p);
      setSuppliers(s);
      setSuppBalances(b);
    });
  }, [refreshKey]);

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await inventoryService.createProduct({
        name: pName,
        unit: pUnit,
        costPrice: Number(pCost || 0),
        salePrice: Number(pSale || 0),
        stockQty: Number(pQty || 0),
        minStockQty: 5,
        currency: pCurrency,
      });
      setPName('');
      setPCost('');
      setPSale('');
      setPQty('');
      setAddProdOpen(false);
      showToast("Mahsulot qo'shildi", 'success');
      onDataChanged();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Xatolik', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className={`grid gap-2 rounded-2xl bg-slate-200 p-1 dark:bg-slate-800 ${role === 'owner' ? 'grid-cols-3' : 'grid-cols-2'}`}>
        {(
          role === 'owner'
            ? ([
                ['stock', 'Ombor'],
                ['stockin', 'Kirim'],
                ['suppliers', 'Firmalar'],
              ] as const)
            : ([
                ['stock', 'Ombor'],
                ['suppliers', 'Firmalar'],
              ] as const)
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setSubTab(k)}
            className={`min-h-[38px] rounded-xl text-xs font-semibold transition-colors ${
              subTab === k ? 'bg-white text-teal-700 shadow-sm dark:bg-slate-900 dark:text-teal-400' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {subTab === 'stock' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold">Mahsulotlar ({products.length})</h3>
            {role === 'owner' && (
              <Button size="sm" onClick={() => setAddProdOpen(true)}>
                <Plus className="h-4 w-4" />
                Mahsulot
              </Button>
            )}
          </div>
          {products.length === 0 ? (
            <EmptyState
              icon={<Package className="h-6 w-6" />}
              title="Ombor bo'sh"
              description="Sotish va kirim uchun mahsulot qo'shing."
            />
          ) : (
            <div className="space-y-2">
              {products.map((p) => (
                <Card key={p.id} className="flex items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="font-semibold">{p.name}</p>
                      {p.stockQty <= p.minStockQty && <Badge tone="warning">Kam</Badge>}
                    </div>
                    <p className="text-xs text-slate-500">
                      {role === 'owner' ? `Kirim: ${formatCurrency(p.costPrice, p.currency)} · ` : ''}
                      Sotuv: {formatCurrency(p.salePrice, p.currency)}
                    </p>
                  </div>
                  <p className="text-sm font-bold">
                    {p.stockQty} {p.unit}
                  </p>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === 'stockin' && role === 'owner' && (
        <StockInForm products={products} suppliers={suppliers} onDataChanged={onDataChanged} />
      )}

      {subTab === 'suppliers' && (
        <SuppliersTab suppliers={suppliers} suppBalances={suppBalances} role={role} onDataChanged={onDataChanged} />
      )}

      <Modal open={addProdOpen} title="Yangi mahsulot" onClose={() => setAddProdOpen(false)}>
        <form className="space-y-3" onSubmit={(e) => void handleCreateProduct(e)}>
          <Input label="Mahsulot nomi" value={pName} onChange={(e) => setPName(e.target.value)} required />
          <div className="grid grid-cols-2 gap-2.5">
            <Select label="Birlik" value={pUnit} onChange={(e) => setPUnit(e.target.value as ProductUnit)}>
              <option value="dona">dona</option>
              <option value="kg">kg</option>
              <option value="litr">litr</option>
              <option value="qop">qop</option>
              <option value="pachka">pachka</option>
              <option value="metr">metr</option>
            </Select>
            <Select label="Valyuta" value={pCurrency} onChange={(e) => setPCurrency(e.target.value as Currency)}>
              <option value="UZS">UZS</option>
              <option value="USD">USD</option>
            </Select>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <Input label="Tannarx" type="number" value={pCost} onChange={(e) => setPCost(e.target.value)} required />
            <Input label="Sotuv narx" type="number" value={pSale} onChange={(e) => setPSale(e.target.value)} required />
            <Input label="Qoldiq" type="number" value={pQty} onChange={(e) => setPQty(e.target.value)} />
          </div>
          <Button type="submit" className="w-full">
            Saqlash
          </Button>
        </form>
      </Modal>
    </div>
  );
}
