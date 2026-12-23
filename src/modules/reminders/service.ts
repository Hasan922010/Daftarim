import { buildReminderMessage } from './templates';

export const remindersService = {
  buildMessage: buildReminderMessage,

  getTelegramUrl(message: string): string {
    return `https://t.me/share/url?url=${encodeURIComponent(' ')}&text=${encodeURIComponent(message)}`;
  },

  getWhatsAppUrl(phone: string | undefined, message: string): string {
    const digits = (phone ?? '').replace(/[^\d]/g, '');
    const prefix = digits ? `https://wa.me/${digits}?text=` : 'https://wa.me/?text=';
    return `${prefix}${encodeURIComponent(message)}`;
  },

  getSmsUrl(phone: string | undefined, message: string): string {
    const clean = (phone ?? '').replace(/[^\d+]/g, '');
    return `sms:${clean}?body=${encodeURIComponent(message)}`;
  },
};
