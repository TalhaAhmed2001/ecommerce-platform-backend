import { z } from 'zod';

export const inventoryProductParamsSchema = z.object({
  productId: z.string().trim().min(1)
});

export const reservationParamsSchema = z.object({
  reservationId: z.string().trim().min(1)
});

export const setInventorySchema = z
  .object({
    availableQty: z.number().int().min(0)
  })
  .strict();

export const createReservationSchema = z.object({
  productId: z.string().trim().min(1),
  quantity: z.number().int().positive(),
  expiresInMinutes: z.number().int().positive()
});

export type InventoryProductParams = z.infer<typeof inventoryProductParamsSchema>;
export type ReservationParams = z.infer<typeof reservationParamsSchema>;
export type SetInventoryInput = z.infer<typeof setInventorySchema>;
export type CreateReservationInput = z.infer<typeof createReservationSchema>;
