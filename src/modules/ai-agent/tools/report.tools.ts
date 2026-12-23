import { ledgerService } from '@/modules/ledger';
import { remindersService } from '@/modules/reminders';
import { analyticsService, exportDailyZReportPdf, exportToExcel } from '@/modules/reports';
import { disambiguateCustomer, resolveCustomer, type ToolHandler } from './shared';

export const exportReportTool: ToolHandler = async (call, ctx) => {
  const format = call.args.format === 'pdf' ? 'pdf' : 'excel';
  if (format === 'excel') {
    const file = await exportToExcel();
    return { status: 'done', reply: `Excel hisobot yuklab olindi: ${file}` };
  }
  const summary = await analyticsService.getDashboardSummary();
  const file = await exportDailyZReportPdf(ctx.shopName, summary);
  return { status: 'done', reply: `PDF hisobot yuklab olindi: ${file}` };
};

export const prepareReminderTool: ToolHandler = async (call, ctx) => {
  const id = call.args.customerId ? String(call.args.customerId) : undefined;
  const name = call.args.customerName ? String(call.args.customerName) : undefined;
  const { customer, candidates } = await resolveCustomer(id, name);
  if (!customer) {
    if (candidates.length > 1) {
      return disambiguateCustomer(call, name, 'Qaysi mijozga eslatma tayyorlansin?', candidates);
    }
    return { status: 'error', reply: `Mijoz topilmadi: ${name ?? ''}` };
  }
  const b = await ledgerService.getEntityBalances('customer', customer.id);
  const useUsd = b.UZS <= 0 && b.USD > 0;
  const msg = remindersService.buildMessage({
    customerName: customer.name,
    shopName: ctx.shopName,
    amount: Math.max(0, useUsd ? b.USD : b.UZS),
    currency: useUsd ? 'USD' : 'UZS',
    dueDate: b.nextDueDate,
    tone: 'soft',
  });
  return { status: 'done', reply: msg };
};
