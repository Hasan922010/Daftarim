import { useEffect, useState } from 'react';
import { customerService } from '@/modules/customers';
import { ledgerService, type Transaction } from '@/modules/ledger';
import { supplierService } from '@/modules/suppliers';
import { db } from '@/shared/db/database';
import { formatCurrency, formatDateTime } from '@/shared/lib/format';
import type { AuditLog } from '@/shared/types/common';
import { Badge, Modal } from '@/shared/ui/primitives';

type HistoryTab = 'transactions' | 'audit';
type EntityFilter = 'all' | 'customer' | 'supplier';

const TX_TYPE_LABELS: Record<Transaction['type'], { label: string; tone: 'danger' | 'success' | 'neutral' }> = {
  debt: { label: 'Qarz', tone: 'danger' },
  payment: { label: "To'lov / Avans", tone: 'success' },
  adjustment: { label: 'Tuzatish', tone: 'neutral' },
};

export function HistoryModal({
  open,
  refreshKey,
  onClose,
}: {
  open: boolean;
  refreshKey: number;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<HistoryTab>('transactions');
  const [entityFilter, setEntityFilter] = useState<EntityFilter>('all');
  const [query, setQuery] = useState('');
  const [txs, setTxs] = useState<Transaction[]>([]);
  const [audits, setAudits] = useState<AuditLog[]>([]);
  const [names, setNames] = useState<Map<string, string>>(new Map());

  useEffect(() => {
    if (!open) return;
    void Promise.all([
      ledgerService.listAllActive(),
      db.auditLogs.orderBy('createdAt').reverse().limit(200).toArray(),
      customerService.list(),
      supplierService.list(),
    ]).then(([allTxs, allAudits, customers, suppliers]) => {
      const map = new Map<string, string>();
      for (const c of customers) map.set(c.id, c.name);
      for (const s of suppliers) map.set(s.id, s.name);
      setTxs(allTxs);
      setAudits(allAudits);
      setNames(map);
    });
  }, [open, refreshKey]);

  const q = query.trim().toLowerCase();

  const filteredTxs = txs.filter((t) => {
    if (entityFilter !== 'all' && t.entityType !== entityFilter) return false;
    if (!q) return true;
    const entityName = (names.get(t.entityId) ?? '').toLowerCase();
    return entityName.includes(q) || (t.note ?? '').toLowerCase().includes(q);
  });

  const filteredAudits = audits.filter((a) => {
    if (!q) return true;
    return a.summary.toLowerCase().includes(q) || a.action.toLowerCase().includes(q);
  });

  return (
    <Modal open={open} title="Barcha operatsiyalar tarixi" onClose={onClose}>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-200 p-1 dark:bg-slate-800">
          {(
            [
              ['transactions', `Tranzaksiyalar (${txs.length})`],
              ['audit', `Operatsiyalar (${audits.length})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`min-h-[38px] rounded-xl text-xs font-semibold transition-colors ${
                tab === key
                  ? 'bg-white text-teal-700 shadow-sm dark:bg-slate-900 dark:text-teal-400'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Ism, izoh yoki amal bo'yicha qidirish..."
          className="min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
        />

        {tab === 'transactions' && (
          <div className="flex gap-1.5">
            {(
              [
                ['all', 'Barchasi'],
                ['customer', 'Mijozlar'],
                ['supplier', 'Firmalar'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setEntityFilter(k)}
                className={`rounded-full px-3 py-1 text-xs font-medium ${
                  entityFilter === k
                    ? 'bg-teal-700 text-white'
                    : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        <div className="max-h-[55vh] space-y-2 overflow-y-auto pr-0.5">
          {tab === 'transactions' ? (
            filteredTxs.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500">Tranzaksiyalar topilmadi</p>
            ) : (
              filteredTxs.map((t) => {
                const meta = TX_TYPE_LABELS[t.type];
                return (
                  <div
                    key={t.id}
                    className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm dark:border-slate-800"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-semibold">
                        {names.get(t.entityId) ?? (t.entityType === 'supplier' ? 'Firma' : 'Mijoz')}
                      </span>
                      <span className="shrink-0 font-bold">{formatCurrency(t.amount, t.currency)}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                      <Badge tone={meta.tone}>{meta.label}</Badge>
                      <span>{t.entityType === 'supplier' ? 'Firma' : 'Mijoz'}</span>
                      <span>· {formatDateTime(t.createdAt)}</span>
                      <span>· {t.createdBy}</span>
                      {t.dueDate && <span>· muddat: {t.dueDate}</span>}
                    </div>
                    {t.note && <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{t.note}</p>}
                  </div>
                );
              })
            )
          ) : filteredAudits.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">Operatsiyalar topilmadi</p>
          ) : (
            filteredAudits.map((a) => (
              <div
                key={a.id}
                className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm dark:border-slate-800"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{a.summary}</span>
                  {a.revertedAt && <Badge tone="warning">Bekor qilingan</Badge>}
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {a.action} · {a.actor} · {formatDateTime(a.createdAt)}
                </p>
              </div>
            ))
          )}
        </div>
      </div>
    </Modal>
  );
}
