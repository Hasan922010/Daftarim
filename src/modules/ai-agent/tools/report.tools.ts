import { z } from 'zod';
import { ledgerService } from '@/modules/ledger';
import { remindersService } from '@/modules/reminders';
import { analyticsService, backupService, exportDailyZReportPdf, exportToExcel } from '@/modules/reports';
import { useSettingsStore, type AppSettings } from '@/modules/settings';
import { formatCurrency } from '@/shared/lib/format';
import { disambiguateCustomer, resolveCustomer, type ToolHandler } from './shared';

const settingsPatchSchema = z.object({
  shopName: z.string().min(1).optional(),
  theme: z.enum(['light', 'dark']).optional(),
  script: z.enum(['latn', 'cyrl']).optional(),
  reminderTone: z.enum(['soft', 'neutral', 'strict']).optional(),
  ttsEnabled: z.boolean().optional(),
  usdRate: z.number().positive().optional(),
  autoLockMinutes: z.number().nonnegative().optional(),
});

export const manageSettingsTool: ToolHandler = async (call) => {
  const patch = settingsPatchSchema.parse(call.args) as Partial<AppSettings>;
  const hasUpdates = Object.keys(patch).length > 0;
  if (hasUpdates) {
    await useSettingsStore.getState().update(patch);
  }
  const s = useSettingsStore.getState().settings;
  return {
    status: 'done',
    reply: `${hasUpdates ? 'Sozlamalar yangilandi. ' : ''}Do'kon: ${s.shopName}, mavzu: ${s.theme}, alifbo: ${s.script}, dollar kursi: ${formatCurrency(s.usdRate, 'UZS')}, TTS: ${s.ttsEnabled ? 'yoqilgan' : "o'chirilgan"}, avto-qulf: ${s.autoLockMinutes} daqiqa.`,
  };
};

export const exportReportTool: ToolHandler = async (call, ctx) => {
  const format = call.args.format === 'pdf' ? 'pdf' : call.args.format === 'json' ? 'json' : 'excel';
  if (format === 'json') {
    const { fileName } = await backupService.exportJson();
    return { status: 'done', reply: `JSON zaxira nusxa yuklab olindi: ${fileName}` };
  }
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
  return {
    status: 'done',
    reply: msg,
    actionLink: { label: 'Telegramda yuborish', url: remindersService.getTelegramUrl(msg) },
  };
};
