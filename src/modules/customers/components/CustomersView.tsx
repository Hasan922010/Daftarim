import { useEffect, useState } from 'react';
import { FileDown, MessageSquare, Plus, Search, Trash2, Users } from 'lucide-react';
import { useAuthStore } from '@/modules/auth';
import { ledgerService, type EntityBalances, type Transaction } from '@/modules/ledger';
import { remindersService } from '@/modules/reminders';
import { exportCustomerSverkaPdf } from '@/modules/reports';
import { useSettingsStore } from '@/modules/settings';
import { formatCurrency, formatShortDate } from '@/shared/lib/format';
import type { Currency } from '@/shared/types/common';
import { Badge, Button, Card, EmptyState, Input, Modal, Select, useToast } from '@/shared/ui/primitives';
import { customerService } from '../service';
import type { Customer } from '../types';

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
  const [selected, setSelected] = useState<Customer | null>(null);
  const [txs, setTxs] = useState<Transaction[]>([]);

  const [name, setName] = useState('');
  const [alias, setAlias] = useState('');
  const [phone, setPhone] = useState('');
  const [limitUZS, setLimitUZS] = useState('');

  const [txType, setTxType] = useState<'debt' | 'payment'>('debt');
  const [txAmount, setTxAmount] = useState('');
  const [txCurrency, setTxCurrency] = useState<Currency>('UZS');
  const [txDueDate, setTxDueDate] = useState('');
  const [txNote, setTxNote] = useState('');

  const role = useAuthStore((s) => s.profile?.role ?? 'owner');
  const settings = useSettingsStore((s) => s.settings);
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

  const openDetail = async (c: Customer) => {
    setSelected(c);
    setTxs(await ledgerService.listByEntity('customer', c.id));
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

  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await customerService.create({
        name,
        alias: alias || undefined,
        phone: phone || undefined,
        creditLimitUZS: limitUZS ? Number(limitUZS) : undefined,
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

  const handleTxSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    try {
      const amount = Number(txAmount);
      if (txType === 'debt') {
        await ledgerService.addDebt({
          entityType: 'customer',
          entityId: selected.id,
          amount,
          currency: txCurrency,
          dueDate: txDueDate || undefined,
          note: txNote || undefined,
        });
      } else {
        await ledgerService.recordPayment({
          entityType: 'customer',
          entityId: selected.id,
          amount,
          currency: txCurrency,
          note: txNote || undefined,
        });
      }
      setTxAmount('');
      setTxNote('');
      setTxs(await ledgerService.listByEntity('customer', selected.id));
      showToast(txType === 'debt' ? 'Nasiya yozildi' : "To'lov qabul qilindi", 'success');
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
          <Input label="Ism" value={name} onChange={(e) => setName(e.target.value)} required />
          <Input label="Laqab / izoh" value={alias} onChange={(e) => setAlias(e.target.value)} />
          <Input label="Telefon" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+998..." />
          <Input
            label="Kredit limiti (UZS)"
            type="number"
            value={limitUZS}
            onChange={(e) => setLimitUZS(e.target.value)}
            placeholder="Ixtiyoriy"
          />
          <Button type="submit" className="w-full">
            Saqlash
          </Button>
        </form>
      </Modal>

      <Modal open={Boolean(selected)} title={selected?.name ?? ''} onClose={() => setSelected(null)}>
        {selected && selectedBal && (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-2xl bg-slate-100 p-3 dark:bg-slate-800">
              <div>
                <p className="text-xs text-slate-500">Joriy qarz</p>
                <p className="text-lg font-bold">{formatCurrency(selectedBal.UZS, 'UZS')}</p>
                {selectedBal.USD !== 0 && (
                  <p className="text-sm font-semibold">{formatCurrency(selectedBal.USD, 'USD')}</p>
                )}
              </div>
              <div className="flex gap-1.5">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={async () => {
                    const file = await exportCustomerSverkaPdf(
                      settings.shopName,
                      selected,
                      txs,
                      selectedBal.UZS,
                      selectedBal.USD
                    );
                    showToast(`Saqlandi: ${file}`, 'success');
                  }}
                >
                  <FileDown className="h-4 w-4" />
                  PDF
                </Button>
                <a
                  href={remindersService.getTelegramUrl(
                    remindersService.buildMessage({
                      customerName: selected.name,
                      shopName: settings.shopName,
                      amount:
                        selectedBal.UZS <= 0 && selectedBal.USD > 0
                          ? selectedBal.USD
                          : Math.max(0, selectedBal.UZS),
                      currency:
                        selectedBal.UZS <= 0 && selectedBal.USD > 0 ? 'USD' : 'UZS',
                      dueDate: selectedBal.nextDueDate,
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

            <form className="space-y-2.5 rounded-2xl border border-slate-200 p-3 dark:border-slate-700" onSubmit={(e) => void handleTxSubmit(e)}>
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

            <div className="space-y-2">
              <h4 className="text-sm font-semibold">Sverka tarixi</h4>
              {txs.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-800"
                >
                  <div>
                    <p className="font-medium">
                      {t.type === 'debt' ? 'Nasiya' : t.type === 'payment' ? "To'lov" : 'Tuzatish'}{' '}
                      · {formatCurrency(t.amount, t.currency)}
                    </p>
                    <p className="text-xs text-slate-500">
                      {formatShortDate(t.createdAt)} {t.note ? `· ${t.note}` : ''}
                    </p>
                  </div>
                  {role === 'owner' && (
                    <button
                      type="button"
                      onClick={async () => {
                        await ledgerService.softDelete(t.id, 'owner');
                        setTxs(await ledgerService.listByEntity('customer', selected.id));
                        onDataChanged();
                      }}
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
