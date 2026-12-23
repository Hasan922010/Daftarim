import { z } from 'zod';

export const completeSaleSchema = z.object({
  customerId: z.string().optional(),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantity: z.number().positive('Miqdor 0 dan katta bolishi kerak'),
        unitPrice: z.number().nonnegative().optional(),
      })
    )
    .min(1, "Savat bo'sh"),
  discount: z.number().nonnegative().default(0),
  currency: z.enum(['UZS', 'USD']).default('UZS'),
  paymentMethod: z.enum(['cash', 'card', 'debt', 'mixed']).default('cash'),
  paidCash: z.number().nonnegative().default(0),
  paidCard: z.number().nonnegative().default(0),
  debtAmount: z.number().nonnegative().default(0),
  dueDate: z.string().optional(),
});

export type CompleteSaleInput = z.infer<typeof completeSaleSchema>;
