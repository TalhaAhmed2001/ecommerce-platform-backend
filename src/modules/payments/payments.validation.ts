import { z } from 'zod';

export const paymentParamsSchema = z.object({
  paymentId: z.string().trim().min(1)
});

export type PaymentParams = z.infer<typeof paymentParamsSchema>;
