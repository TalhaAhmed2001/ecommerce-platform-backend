import { type Prisma, type Product, ProductStatus } from '@prisma/client';
import { prisma } from '../../shared/db/prisma.js';

const productOrderBy: Prisma.ProductOrderByWithRelationInput[] = [
  { createdAt: 'desc' },
  { id: 'desc' }
];

export const listActiveProducts = (search?: string): Promise<Product[]> => {
  return prisma.product.findMany({
    where: {
      status: ProductStatus.ACTIVE,
      ...(search
        ? {
            name: {
              contains: search,
              mode: 'insensitive'
            }
          }
        : {})
    },
    orderBy: productOrderBy
  });
};

export const findActiveProductById = (id: string): Promise<Product | null> => {
  return prisma.product.findFirst({
    where: {
      id,
      status: ProductStatus.ACTIVE
    }
  });
};

export const listAllProducts = (): Promise<Product[]> => {
  return prisma.product.findMany({
    orderBy: productOrderBy
  });
};

export const createProduct = (data: Prisma.ProductCreateInput): Promise<Product> => {
  return prisma.product.create({ data });
};

export const findProductById = (id: string): Promise<Product | null> => {
  return prisma.product.findUnique({ where: { id } });
};

export const updateProduct = (id: string, data: Prisma.ProductUpdateInput): Promise<Product> => {
  return prisma.product.update({
    where: { id },
    data
  });
};
