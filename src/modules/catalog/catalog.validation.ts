import { ProductStatus } from '@prisma/client';
import { z } from 'zod';

export const productIdParamsSchema = z.object({
  id: z.string().min(1)
});

export const productSearchQuerySchema = z.object({
  search: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().trim().min(1).optional()
  )
});

export const createProductSchema = z.object({
  name: z.string().trim().min(1),
  description: z.string().trim().min(1).nullable().optional(),
  priceCents: z.number().int().positive(),
  status: z.nativeEnum(ProductStatus).optional()
});

export const updateProductSchema = z
  .object({
    name: z.string().trim().min(1).optional(),
    description: z.string().trim().min(1).nullable().optional(),
    priceCents: z.number().int().positive().optional(),
    status: z.nativeEnum(ProductStatus).optional()
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field is required'
  });

export type ProductIdParams = z.infer<typeof productIdParamsSchema>;
export type ProductSearchQuery = z.infer<typeof productSearchQuerySchema>;
export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
