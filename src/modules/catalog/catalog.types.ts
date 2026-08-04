import type { Product, ProductStatus } from '@prisma/client';

export type ProductDto = {
  id: string;
  name: string;
  description: string | null;
  priceCents: number;
  status: ProductStatus;
  createdAt: Date;
  updatedAt: Date;
};

export const toProductDto = (product: Product): ProductDto => ({
  id: product.id,
  name: product.name,
  description: product.description,
  priceCents: product.priceCents,
  status: product.status,
  createdAt: product.createdAt,
  updatedAt: product.updatedAt
});
