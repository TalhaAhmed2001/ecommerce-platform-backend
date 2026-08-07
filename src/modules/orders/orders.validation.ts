import { z } from 'zod';

const MAX_DATABASE_INT = 2_147_483_647;

const checkoutItemSchema = z
  .object({
    productId: z.string().trim().min(1),
    quantity: z.number().int().positive().max(MAX_DATABASE_INT)
  })
  .strict();

export const checkoutSchema = z
  .object({
    items: z.array(checkoutItemSchema).min(1)
  })
  .strict()
  .superRefine((input, context) => {
    const productIds = new Set<string>();

    input.items.forEach((item, index) => {
      if (productIds.has(item.productId)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Duplicate productId is not allowed',
          path: ['items', index, 'productId']
        });
      }
      productIds.add(item.productId);
    });
  });

export const orderParamsSchema = z.object({
  orderId: z.string().trim().min(1)
});

export type CheckoutInput = z.infer<typeof checkoutSchema>;
export type OrderParams = z.infer<typeof orderParamsSchema>;
