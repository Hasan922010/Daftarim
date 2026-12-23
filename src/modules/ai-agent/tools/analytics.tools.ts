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

function inDateRange(iso: string, dateFrom?: string, dateTo?: string): boolean {
  const d = iso.slice(0, 10);
  if (dateFrom && d < dateFrom) return false;
  if (dateTo && d > dateTo) return false;
  return true;
}

export const getAnalyticsTool: ToolHandler = async (call, ctx) => {
  const dateFrom = call.args.dateFrom ? String(call.args.dateFrom).slice(0, 10) : undefined;
  const dateTo = call.args.dateTo ? String(call.args.dateTo).slice(0, 10) : undefined;
  const s = await analyticsService.getDashboardSummary();
  const totalCustUzsEq = s.customerDebtUZS + s.customerDebtUSD * ctx.usdRate;
  const totalSuppUzsEq = s.supplierDebtUZS + s.supplierDebtUSD * ctx.usdRate;

  if (dateFrom || dateTo) {
    const sales = (await salesService.listRecent(500)).filter(
      (x) => x.status === 'completed' && inDateRange(x.createdAt, dateFrom, dateTo)
    );
    const salesUZS = sales.filter((x) => x.currency === 'UZS').reduce((a, b) => a + b.totalAmount, 0);
    const profitUZS = sales.filter((x) => x.currency === 'UZS').reduce((a, b) => a + b.grossProfit, 0);
    const salesUSD = sales.filter((x) => x.currency === 'USD').reduce((a, b) => a + b.totalAmount, 0);
    return {
      status: 'done',
      reply: `${dateFrom ?? '...'} — ${dateTo ?? '...'}: savdo ${formatCurrency(salesUZS, 'UZS')}${salesUSD > 0 ? ` + ${formatCurrency(salesUSD, 'USD')}` : ''}, foyda ${formatCurrency(profitUZS, 'UZS')} (${sales.length} ta sotuv).`,
    };
  }

  return {
    status: 'done',
    reply: `Bugungi savdo ${formatCurrency(s.todaySalesUZS, 'UZS')}, sof foyda ${formatCurrency(s.todayProfitUZS, 'UZS')}. Jami haqqingiz ${formatCurrency(s.customerDebtUZS, 'UZS')}${s.customerDebtUSD > 0 ? ` + ${formatCurrency(s.customerDebtUSD, 'USD')} (ekv: ${formatCurrency(totalCustUzsEq, 'UZS')})` : ''}, firmalarga qarz ${formatCurrency(s.supplierDebtUZS, 'UZS')}${s.supplierDebtUSD > 0 ? ` + ${formatCurrency(s.supplierDebtUSD, 'USD')} (ekv: ${formatCurrency(totalSuppUzsEq, 'UZS')})` : ''}${s.supplierAdvanceUZS > 0 ? `, firmalardagi avans ${formatCurrency(s.supplierAdvanceUZS, 'UZS')}` : ''}.`,
  };
};

export const getHistoryTool: ToolHandler = async (call) => {
  const scope = String(call.args.scope ?? 'transactions');
  const limit = Math.min(40, Math.max(1, Number(call.args.limit ?? 12)));
  const dateFrom = call.args.dateFrom ? String(call.args.dateFrom).slice(0, 10) : undefined;
  const dateTo = call.args.dateTo ? String(call.args.dateTo).slice(0, 10) : undefined;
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
      if (!inDateRange(t.createdAt, dateFrom, dateTo)) return false;
      if (!q) return true;
      const n = normalizeUzbekText(names.get(t.entityId) ?? '');
      const note = normalizeUzbekText(t.note ?? '');
      return n.includes(q) || note.includes(q);
    });
    const list = filtered
      .slice(0, limit)
      .map((t) => {
        const label = t.type === 'debt' ? 'Qarz' : t.type === 'payment' ? "To'lov/Avans" : 'Tuzatish';
        return `• ${t.createdAt.slice(0, 10)} — ${names.get(t.entityId) ?? t.entityType} · ${label} · ${formatCurrency(t.amount, t.currency)}${t.note ? ` (${t.note})` : ''}`;
      })
      .join('\n');
    sections.push(`Tranzaksiyalar (${filtered.length} ta):\n${list || "— Yo'q"}`);
  }

  if (scope === 'sales' || scope === 'all') {
    const sales = (await salesService.listRecent(200)).filter((s) =>
      inDateRange(s.createdAt, dateFrom, dateTo)
    );
    const list = sales
      .slice(0, limit)
      .map((s) => `• ${s.createdAt.slice(0, 10)} — ${formatCurrency(s.totalAmount, s.currency)} (${s.paymentMethod}, ${s.status})`)
      .join('\n');
    sections.push(`Sotuvlar (${sales.length} ta):\n${list || "— Yo'q"}`);
  }

  if (scope === 'stock_ins' || scope === 'all') {
    const ins = (await inventoryService.listStockIns(200)).filter((s) =>
      inDateRange(s.createdAt, dateFrom, dateTo)
    );
    const list = ins
      .slice(0, limit)
      .map((s) => `• ${s.createdAt.slice(0, 10)} — ${formatCurrency(s.totalAmount, s.currency)} (${s.paymentMethod}, ${s.items.length} xil)`)
      .join('\n');
    sections.push(`Kirimlar (${ins.length} ta):\n${list || "— Yo'q"}`);
  }

  if (scope === 'audit' || scope === 'all') {
    const logs = (await db.auditLogs.orderBy('createdAt').reverse().limit(200).toArray()).filter((l) =>
      inDateRange(l.createdAt, dateFrom, dateTo)
    );
    const list = logs
      .slice(0, limit)
      .map((l) => `• ${l.createdAt.slice(0, 10)} — ${l.summary} (${l.actor}${l.revertedAt ? ', bekor qilingan' : ''})`)
      .join('\n');
    sections.push(`Audit log (${logs.length} ta):\n${list || "— Yo'q"}`);
  }

  return { status: 'done', reply: sections.join('\n\n') };
};

export const undoLastActionTool: ToolHandler = async () => {
  const res = await undoManager.undoLastAction();
  return { status: 'done', reply: res.summary };
};

export const navigateAndFilterTool: ToolHandler = async (call) => {
  const tab = String(call.args.tab ?? 'dashboard');
  return { status: 'done', reply: `${tab} bo'limi ochildi.`, navigateTo: tab };
};
