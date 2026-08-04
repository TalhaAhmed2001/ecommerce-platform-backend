import { UserRole } from '@prisma/client';
import { Router } from 'express';
import { authMiddleware } from '../../shared/middleware/authMiddleware.js';
import { authorizeRoles } from '../../shared/middleware/authorizeRoles.js';
import { validateRequest } from '../../shared/middleware/validateRequest.js';
import * as catalogController from './catalog.controller.js';
import {
  createProductSchema,
  productIdParamsSchema,
  productSearchQuerySchema,
  updateProductSchema
} from './catalog.validation.js';

export const catalogRoutes = Router();
export const adminCatalogRoutes = Router();

catalogRoutes.get(
  '/',
  validateRequest({ query: productSearchQuerySchema }),
  catalogController.listPublicProducts
);
catalogRoutes.get(
  '/:id',
  validateRequest({ params: productIdParamsSchema }),
  catalogController.getPublicProduct
);

adminCatalogRoutes.use(authMiddleware, authorizeRoles(UserRole.ADMIN));
adminCatalogRoutes.post(
  '/',
  validateRequest({ body: createProductSchema }),
  catalogController.createProduct
);
adminCatalogRoutes.get('/', catalogController.listAdminProducts);
adminCatalogRoutes.patch(
  '/:id',
  validateRequest({ params: productIdParamsSchema, body: updateProductSchema }),
  catalogController.updateProduct
);
