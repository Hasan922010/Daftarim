import { useEffect, useState } from 'react';
import { Camera, ContactRound, Plus, Search, Users } from 'lucide-react';
import { useAuthStore } from '@/modules/auth';
import { ledgerService, type EntityBalances, type Transaction } from '@/modules/ledger';
import { formatCurrency } from '@/shared/lib/format';
import { Badge, Button, Card, EmptyState, Input, Modal, useToast } from '@/shared/ui/primitives';
import { customerService } from '../service';
import type { Customer } from '../types';
import { CustomerDetailModal } from './CustomerDetailModal';
import { LedgerImportModal } from './LedgerImportModal';

type ContactNavigator = Navigator & {
  contacts?: {
    select: (
      props: Array<'name' | 'tel'>,
      opts?: { multiple?: boolean }
    ) => Promise<Array<{ name?: string[]; tel?: string[] }>>;
  };
};

function canPickContacts(): boolean {
  return typeof navigator !== 'undefined' && typeof (navigator as ContactNavigator).contacts?.select === 'function';
}

type FilterKind = 'all' | 'overdue' | 'due_soon' | 'over_limit' | 'clear';

export function CustomersView({
  refreshKey,
  onDataChanged,
}: {
  refreshKey: number;
  onDataChanged: () => void;
}) {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [balances, setBalances] = useState<Map<string, EntityBalances>>(new Map());
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterKind>('all');
  const [addOpen, setAddOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [selected, setSelected] = useState<Customer | null>(null);
  const [txs, setTxs] = useState<Transaction[]>([]);

  const [name, setName] = useState('');
  const [alias, setAlias] = useState('');
  const [phone, setPhone] = useState('');
  const [limitUZS, setLimitUZS] = useState('');

  const role = useAuthStore((s) => s.profile?.role ?? 'owner');
  const { showToast } = useToast();

  useEffect(() => {
    void Promise.all([
      customerService.list(),
      ledgerService.getAllBalancesMap('customer'),
    ]).then(([c, b]) => {
      setCustomers(c);
      setBalances(b);
    });
  }, [refreshKey]);

  const reloadTransactions = async (customerId: string) => {
    setTxs(await ledgerService.listByEntity('customer', customerId));
  };

  const openDetail = async (c: Customer) => {
    setSelected(c);
    await reloadTransactions(c.id);
  };

  const filtered = customers.filter((c) => {
    const q = query.trim().toLowerCase();
    const matchText =
      !q ||
      c.name.toLowerCase().includes(q) ||
      c.alias?.toLowerCase().includes(q) ||
      c.phone?.toLowerCase().includes(q);
    if (!matchText) return false;

    const b = balances.get(c.id) ?? { UZS: 0, USD: 0, overdueCount: 0, dueSoonCount: 0 };
    if (filter === 'overdue') return b.overdueCount > 0;
    if (filter === 'due_soon') return b.dueSoonCount > 0;
    if (filter === 'over_limit') {
      return Boolean(
        (c.creditLimitUZS && b.UZS > c.creditLimitUZS) ||
          (c.creditLimitUSD && b.USD > c.creditLimitUSD)
      );
    }
    if (filter === 'clear') return b.UZS <= 0 && b.USD <= 0;
    return true;
  });

  const handlePickContact = async () => {
    const picker = (navigator as ContactNavigator).contacts;
    if (!picker) return;
    try {
      const picked = await picker.select(['name', 'tel'], { multiple: false });
      const first = picked[0];
      if (!first) return;
      const pickedName = first.name?.find((n) => n.trim());
      const pickedPhone = first.tel?.find((t) => t.trim());
      if (pickedName) setName(pickedName.trim());
      if (pickedPhone) setPhone(pickedPhone.trim());
    } catch {
      // User cancelled or browser denied contact access.
    }
  };

  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await customerService.create({
        name,
        alias: alias || undefined,
        phone: phone || undefined,
        creditLimitUZS: role === 'owner' && limitUZS ? Number(limitUZS) : undefined,
      });
      setName('');
      setAlias('');
      setPhone('');
      setLimitUZS('');
      setAddOpen(false);
      showToast("Mijoz qo'shildi", 'success');
      onDataChanged();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Xatolik', 'error');
    }
  };

  const selectedBal = selected
    ? balances.get(selected.id) ?? { UZS: 0, USD: 0, overdueCount: 0, dueSoonCount: 0 }
    : null;

  return (
    <div className="space-y-3.5">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Mijoz ismi, laqab, telefon..."
            className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white pl-10 pr-3 text-sm focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
          />
        </div>
        <Button
          variant="secondary"
          aria-label="Qog'oz daftardan import"
          onClick={() => setImportOpen(true)}
          className="px-3"
        >
          <Camera className="h-4 w-4" aria-hidden="true" />
        </Button>
        <Button onClick={() => setAddOpen(true)}>
          <Plus className="h-4 w-4" />
          Mijoz
        </Button>
      </div>

      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {(
          [
            ['all', 'Barchasi'],
            ['overdue', "Muddati o'tgan"],
            ['due_soon', 'Yaqin (3 kun)'],
            ['over_limit', 'Limit oshgan'],
            ['clear', "Qarzi yo'q"],
          ] as Array<[FilterKind, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium ${
              filter === key
                ? 'bg-teal-700 text-white'
                : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title="Mijozlar topilmadi"
          description="Yangi mijoz qo'shib, qarz va to'lovlarni yuritishni boshlang."
          action={<Button onClick={() => setAddOpen(true)}>Yangi mijoz</Button>}
        />
      ) : (
        <div className="space-y-2.5">
          {filtered.map((c) => {
            const b = balances.get(c.id) ?? { UZS: 0, USD: 0, overdueCount: 0, dueSoonCount: 0 };
            return (
              <Card key={c.id} onClick={() => void openDetail(c)} className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="truncate font-semibold">{c.name}</p>
                    {b.overdueCount > 0 && <Badge tone="danger">Muddat o'tgan</Badge>}
                  </div>
                  <p className="text-xs text-slate-500">
                    {[c.alias, c.phone].filter(Boolean).join(' · ') || 'Telefon kiritilmagan'}
                  </p>
                </div>
                <div className="text-right">
                  <p className={`font-bold ${b.UZS > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600'}`}>
                    {formatCurrency(b.UZS, 'UZS')}
                  </p>
                  {b.USD !== 0 && <p className="text-xs font-medium">{formatCurrency(b.USD, 'USD')}</p>}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal open={addOpen} title="Yangi mijoz" onClose={() => setAddOpen(false)}>
        <form className="space-y-3" onSubmit={(e) => void handleCreateCustomer(e)}>
          {canPickContacts() && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="w-full"
              onClick={() => void handlePickContact()}
            >
              <ContactRound className="h-4 w-4" aria-hidden="true" />
              Kontaktlardan tanlash
            </Button>
          )}
          <Input label="Ism" value={name} onChange={(e) => setName(e.target.value)} required />
          <Input label="Laqab / izoh" value={alias} onChange={(e) => setAlias(e.target.value)} />
          <Input label="Telefon" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+998..." />
          {role === 'owner' && (
            <Input
              label="Kredit limiti (UZS)"
              type="number"
              value={limitUZS}
              onChange={(e) => setLimitUZS(e.target.value)}
              placeholder="Ixtiyoriy"
            />
          )}
          <Button type="submit" className="w-full">
            Saqlash
          </Button>
        </form>
      </Modal>

      <LedgerImportModal
        open={importOpen}
        existingCustomers={customers}
        onClose={() => setImportOpen(false)}
        onDataChanged={onDataChanged}
      />

      <CustomerDetailModal
        key={selected?.id ?? 'none'}
        customer={selected}
        balance={selectedBal}
        transactions={txs}
        role={role}
        onClose={() => setSelected(null)}
        onReloadTransactions={reloadTransactions}
        onDataChanged={onDataChanged}
      />
    </div>
  );
}
