import { z } from 'zod';

const entityTypeSchema = z.enum(['customer', 'supplier']);
const currencySchema = z.enum(['UZS', 'USD']);

export const addDebtSchema = z.object({
  entityType: entityTypeSchema.default('customer'),
  entityId: z.string().min(1),
  amount: z.number().positive('Summa 0 dan katta bolishi kerak'),
  currency: currencySchema.default('UZS'),
  dueDate: z.string().optional(),
  note: z.string().trim().max(300).optional(),
  sourceType: z.enum(['manual', 'sale', 'stock_in', 'ai']).default('manual'),
  sourceId: z.string().optional(),
});

export const recordPaymentSchema = z.object({
  entityType: entityTypeSchema.default('customer'),
  entityId: z.string().min(1),
  amount: z.number().positive("To'lov summasi 0 dan katta bolishi kerak"),
  currency: currencySchema.default('UZS'),
  note: z.string().trim().max(300).optional(),
  sourceType: z.enum(['manual', 'sale', 'stock_in', 'ai']).default('manual'),
});

export type AddDebtInput = z.input<typeof addDebtSchema>;
export type RecordPaymentInput = z.input<typeof recordPaymentSchema>;
