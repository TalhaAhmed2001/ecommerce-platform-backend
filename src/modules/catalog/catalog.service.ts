import { AppError } from '../../shared/errors/AppError.js';
import * as catalogRepository from './catalog.repository.js';
import { toProductDto, type ProductDto } from './catalog.types.js';
import type { CreateProductInput, UpdateProductInput } from './catalog.validation.js';

export const listPublicProducts = async (search?: string): Promise<ProductDto[]> => {
  const products = await catalogRepository.listActiveProducts(search);
  return products.map(toProductDto);
};

export const getPublicProduct = async (id: string): Promise<ProductDto> => {
  const product = await catalogRepository.findActiveProductById(id);
  if (!product) {
    throw new AppError('Product not found', 404);
  }

  return toProductDto(product);
};

export const createProduct = async (input: CreateProductInput): Promise<ProductDto> => {
  const product = await catalogRepository.createProduct({
    name: input.name,
    description: input.description,
    priceCents: input.priceCents,
    status: input.status
  });

  return toProductDto(product);
};

export const listAdminProducts = async (): Promise<ProductDto[]> => {
  const products = await catalogRepository.listAllProducts();
  return products.map(toProductDto);
};

export const updateProduct = async (id: string, input: UpdateProductInput): Promise<ProductDto> => {
  const existingProduct = await catalogRepository.findProductById(id);
  if (!existingProduct) {
    throw new AppError('Product not found', 404);
  }

  const product = await catalogRepository.updateProduct(id, input);
  return toProductDto(product);
};
