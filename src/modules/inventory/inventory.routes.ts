import { UserRole } from '@prisma/client';
import { Router } from 'express';
import { authMiddleware } from '../../shared/middleware/authMiddleware.js';
import { authorizeRoles } from '../../shared/middleware/authorizeRoles.js';
import { validateRequest } from '../../shared/middleware/validateRequest.js';
import * as inventoryController from './inventory.controller.js';
import { inventoryProductParamsSchema, setInventorySchema } from './inventory.validation.js';

export const inventoryRoutes = Router();
export const adminInventoryRoutes = Router();

inventoryRoutes.get(
  '/:productId',
  validateRequest({ params: inventoryProductParamsSchema }),
  inventoryController.getPublicInventory
);

adminInventoryRoutes.use(authMiddleware, authorizeRoles(UserRole.ADMIN));

adminInventoryRoutes.put(
  '/:productId',
  validateRequest({ params: inventoryProductParamsSchema, body: setInventorySchema }),
  inventoryController.setInventory
);
adminInventoryRoutes.get(
  '/:productId',
  validateRequest({ params: inventoryProductParamsSchema }),
  inventoryController.getAdminInventory
);
