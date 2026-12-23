import { z } from 'zod';

export const customerInputSchema = z.object({
  name: z.string().trim().min(1, 'Mijoz ismi kiritilishi shart').max(100),
  alias: z.string().trim().max(100).optional(),
  phone: z.string().trim().max(30).optional(),
  creditLimitUZS: z.number().nonnegative().optional(),
  creditLimitUSD: z.number().nonnegative().optional(),
});

export type CustomerInput = z.infer<typeof customerInputSchema>;
