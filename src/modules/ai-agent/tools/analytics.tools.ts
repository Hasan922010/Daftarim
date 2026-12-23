import { customerService } from '@/modules/customers';
import { inventoryService } from '@/modules/inventory';
import { ledgerService, undoManager } from '@/modules/ledger';
import { analyticsService } from '@/modules/reports';
import { salesService } from '@/modules/sales';
import { supplierService } from '@/modules/suppliers';
import { db } from '@/shared/db/database';
import { formatCurrency } from '@/shared/lib/format';
import { normalizeUzbekText } from '@/shared/lib/i18n';
import type { ToolHandler } from './shared';

export const getAnalyticsTool: ToolHandler = async () => {
  const s = await analyticsService.getDashboardSummary();
  return {
    status: 'done',
    reply: `Bugungi savdo ${formatCurrency(s.todaySalesUZS, 'UZS')}, sof foyda ${formatCurrency(s.todayProfitUZS, 'UZS')}. Jami haqqingiz ${formatCurrency(s.customerDebtUZS, 'UZS')}, yetkazib beruvchilarga qarz ${formatCurrency(s.supplierDebtUZS, 'UZS')}${s.supplierAdvanceUZS > 0 ? `, firmalardagi avans ${formatCurrency(s.supplierAdvanceUZS, 'UZS')}` : ''}.`,
  };
};

export const getHistoryTool: ToolHandler = async (call) => {
  const scope = String(call.args.scope ?? 'transactions');
  const limit = Math.min(40, Math.max(1, Number(call.args.limit ?? 12)));
  const q = normalizeUzbekText(String(call.args.entityName ?? ''));
  const sections: string[] = [];

  if (scope === 'transactions' || scope === 'all') {
    const [txs, customers, suppliers] = await Promise.all([
      ledgerService.listAllActive(),
      customerService.list(),
      supplierService.list(),
    ]);
    const names = new Map<string, string>();
    for (const c of customers) names.set(c.id, c.name);
    for (const s of suppliers) names.set(s.id, s.name);
    const filtered = txs.filter((t) => {
      if (!q) return true;
      const n = normalizeUzbekText(names.get(t.entityId) ?? '');
      const note = normalizeUzbekText(t.note ?? '');
      return n.includes(q) || note.includes(q);
    });
    const list = filtered
      .slice(0, limit)
      .map((t) => {
        const label = t.type === 'debt' ? 'qarz' : t.type === 'payment' ? "to'lov/avans" : 'tuzatish';
        return `${t.createdAt.slice(0, 10)} [${t.id}] ${names.get(t.entityId) ?? t.entityType} ${label} ${formatCurrency(t.amount, t.currency)}${t.note ? ` (${t.note})` : ''}`;
      })
      .join('; ');
    sections.push(`Tranzaksiyalar (${filtered.length} ta): ${list || "yo'q"}`);
  }

  if (scope === 'sales' || scope === 'all') {
    const sales = await salesService.listRecent(limit);
    const list = sales
      .map((s) => `${s.createdAt.slice(0, 10)} [${s.id}] ${formatCurrency(s.totalAmount, s.currency)} (${s.paymentMethod}, ${s.status})`)
      .join('; ');
    sections.push(`Sotuvlar (${sales.length} ta): ${list || "yo'q"}`);
  }

  if (scope === 'stock_ins' || scope === 'all') {
    const ins = await inventoryService.listStockIns(limit);
    const list = ins
      .map((s) => `${s.createdAt.slice(0, 10)} ${formatCurrency(s.totalAmount, s.currency)} (${s.paymentMethod}, ${s.items.length} xil)`)
      .join('; ');
    sections.push(`Kirimlar (${ins.length} ta): ${list || "yo'q"}`);
  }

  if (scope === 'audit' || scope === 'all') {
    const logs = await db.auditLogs.orderBy('createdAt').reverse().limit(limit).toArray();
    const list = logs
      .map((l) => `${l.createdAt.slice(0, 10)} ${l.summary} (${l.actor}${l.revertedAt ? ', bekor qilingan' : ''})`)
      .join('; ');
    sections.push(`Audit log (${logs.length} ta): ${list || "yo'q"}`);
  }

  return { status: 'done', reply: sections.join(' | ') };
};

export const undoLastActionTool: ToolHandler = async () => {
  const res = await undoManager.undoLastAction();
  return { status: 'done', reply: res.summary };
};

export const navigateAndFilterTool: ToolHandler = async (call) => {
  const tab = String(call.args.tab ?? 'dashboard');
  return { status: 'done', reply: `${tab} bo'limi ochildi.`, navigateTo: tab };
};
