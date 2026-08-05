import { UserRole } from '@prisma/client';
import { Router } from 'express';
import { authMiddleware } from '../../shared/middleware/authMiddleware.js';
import { authorizeRoles } from '../../shared/middleware/authorizeRoles.js';
import { validateRequest } from '../../shared/middleware/validateRequest.js';
import * as inventoryController from './inventory.controller.js';
import {
  createReservationSchema,
  inventoryProductParamsSchema,
  reservationParamsSchema,
  setInventorySchema
} from './inventory.validation.js';

export const inventoryRoutes = Router();
export const adminInventoryRoutes = Router();

inventoryRoutes.get(
  '/:productId',
  validateRequest({ params: inventoryProductParamsSchema }),
  inventoryController.getPublicInventory
);

adminInventoryRoutes.use(authMiddleware, authorizeRoles(UserRole.ADMIN));

// TODO: Order checkout will call the reservation service directly once checkout is implemented.
adminInventoryRoutes.post(
  '/reservations',
  validateRequest({ body: createReservationSchema }),
  inventoryController.reserveInventory
);
adminInventoryRoutes.post(
  '/reservations/:reservationId/release',
  validateRequest({ params: reservationParamsSchema }),
  inventoryController.releaseReservation
);
adminInventoryRoutes.post(
  '/reservations/:reservationId/commit',
  validateRequest({ params: reservationParamsSchema }),
  inventoryController.commitReservation
);
adminInventoryRoutes.post(
  '/reservations/:reservationId/expire',
  validateRequest({ params: reservationParamsSchema }),
  inventoryController.expireReservation
);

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
