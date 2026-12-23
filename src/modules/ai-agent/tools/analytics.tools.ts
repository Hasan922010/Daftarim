import { undoManager } from '@/modules/ledger';
import { analyticsService } from '@/modules/reports';
import { formatCurrency } from '@/shared/lib/format';
import type { ToolHandler } from './shared';

export const getAnalyticsTool: ToolHandler = async () => {
  const s = await analyticsService.getDashboardSummary();
  return {
    status: 'done',
    reply: `Bugungi savdo ${formatCurrency(s.todaySalesUZS, 'UZS')}, sof foyda ${formatCurrency(s.todayProfitUZS, 'UZS')}. Jami haqqingiz ${formatCurrency(s.customerDebtUZS, 'UZS')}, yetkazib beruvchilarga qarz ${formatCurrency(s.supplierDebtUZS, 'UZS')}.`,
  };
};

export const undoLastActionTool: ToolHandler = async () => {
  const res = await undoManager.undoLastAction();
  return { status: 'done', reply: res.summary };
};

export const navigateAndFilterTool: ToolHandler = async (call) => {
  const tab = String(call.args.tab ?? 'dashboard');
  return { status: 'done', reply: `${tab} bo'limi ochildi.`, navigateTo: tab };
};
