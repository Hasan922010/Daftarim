import { z } from 'zod';

export const productUnitSchema = z.enum(['dona', 'kg', 'litr', 'qop', 'pachka', 'metr']);
export const currencySchema = z.enum(['UZS', 'USD']);

export const productInputSchema = z.object({
  name: z.string().trim().min(1, 'Mahsulot nomi shart').max(120),
  barcode: z.string().trim().max(64).optional(),
  category: z.string().trim().max(64).optional(),
  unit: productUnitSchema.default('dona'),
  costPrice: z.number().nonnegative('Kirim narxi manfiy bolmasligi kerak'),
  salePrice: z.number().nonnegative('Sotuv narxi manfiy bolmasligi kerak'),
  stockQty: z.number().nonnegative().default(0),
  minStockQty: z.number().nonnegative().default(5),
  currency: currencySchema.default('UZS'),
});

export const stockInInputSchema = z.object({
  supplierId: z.string().optional(),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantity: z.number().positive('Miqdor 0 dan katta bolishi kerak'),
        unitCost: z.number().nonnegative('Narx manfiy bolmasligi kerak'),
      })
    )
    .min(1, 'Kamida 1 ta mahsulot tanlang'),
  paidAmount: z.number().nonnegative().optional(),
  currency: currencySchema.default('UZS'),
  paymentMethod: z.enum(['cash', 'card', 'debt', 'mixed']).default('cash'),
  note: z.string().trim().max(300).optional(),
});

export type ProductInput = z.infer<typeof productInputSchema>;
export type StockInInput = z.infer<typeof stockInInputSchema>;
