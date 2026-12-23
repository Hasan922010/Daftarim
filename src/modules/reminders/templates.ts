import type { ReminderTone } from '@/modules/settings';
import { formatCurrency, formatShortDate } from '@/shared/lib/format';
import type { Currency } from '@/shared/types/common';

export function buildReminderMessage(params: {
  customerName: string;
  shopName: string;
  amount: number;
  currency: Currency;
  dueDate?: string;
  tone: ReminderTone;
  shareUrl?: string;
}): string {
  const sum = formatCurrency(params.amount, params.currency);
  const due = params.dueDate ? ` (muddat: ${formatShortDate(params.dueDate)})` : '';
  const link = params.shareUrl ? `\nSverka: ${params.shareUrl}` : '';

  if (params.tone === 'strict') {
    return `Hurmatli ${params.customerName}, ${params.shopName} do'konidan ${sum} qarzingiz${due} bo'yicha to'lov muddati kelgan. Iltimos, to'lovni amalga oshiring.${link}`;
  }
  if (params.tone === 'neutral') {
    return `Salom, ${params.customerName}. ${params.shopName} do'konidagi joriy qarzingiz: ${sum}${due}. Eslatib o'tdik.${link}`;
  }
  return `Assalomu alaykum, ${params.customerName}! ${params.shopName} do'konidan sizga kichik eslatma: joriy hisobingiz ${sum}${due}. Imkoningiz bo'lganda xabar bering, rahmat!${link}`;
}
