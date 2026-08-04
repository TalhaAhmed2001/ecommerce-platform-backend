import { asyncHandler } from '../../shared/utils/asyncHandler.js';
import * as catalogService from './catalog.service.js';
import type {
  CreateProductInput,
  ProductIdParams,
  ProductSearchQuery,
  UpdateProductInput
} from './catalog.validation.js';

export const listPublicProducts = asyncHandler(async (req, res) => {
  const query = req.query as ProductSearchQuery;
  const products = await catalogService.listPublicProducts(query.search);
  res.status(200).json({ products });
});

export const getPublicProduct = asyncHandler(async (req, res) => {
  const params = req.params as ProductIdParams;
  const product = await catalogService.getPublicProduct(params.id);
  res.status(200).json({ product });
});

export const createProduct = asyncHandler(async (req, res) => {
  const product = await catalogService.createProduct(req.body as CreateProductInput);
  res.status(201).json({ product });
});

export const listAdminProducts = asyncHandler(async (_req, res) => {
  const products = await catalogService.listAdminProducts();
  res.status(200).json({ products });
});

export const updateProduct = asyncHandler(async (req, res) => {
  const params = req.params as ProductIdParams;
  const product = await catalogService.updateProduct(params.id, req.body as UpdateProductInput);
  res.status(200).json({ product });
});
