import { z } from 'zod';

export const inventoryProductParamsSchema = z.object({
  productId: z.string().trim().min(1)
});

export const setInventorySchema = z
  .object({
    availableQty: z.number().int().min(0)
  })
  .strict();

export type InventoryProductParams = z.infer<typeof inventoryProductParamsSchema>;
export type SetInventoryInput = z.infer<typeof setInventorySchema>;
