import { z } from 'zod';

export const supplierInputSchema = z.object({
  name: z.string().trim().min(1, 'Yetkazib beruvchi nomi shart').max(100),
  phone: z.string().trim().max(30).optional(),
  note: z.string().trim().max(200).optional(),
});

export type SupplierInput = z.infer<typeof supplierInputSchema>;
