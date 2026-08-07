import { Router } from 'express';
import { authMiddleware } from '../../shared/middleware/authMiddleware.js';
import { validateCurrentUser } from '../../shared/middleware/validateCurrentUser.js';
import { validateRequest } from '../../shared/middleware/validateRequest.js';
import * as ordersController from './orders.controller.js';
import { checkoutSchema, orderParamsSchema } from './orders.validation.js';

export const ordersRoutes = Router();

ordersRoutes.use(authMiddleware, validateCurrentUser);
ordersRoutes.post(
  '/checkout',
  validateRequest({ body: checkoutSchema }),
  ordersController.checkout
);
ordersRoutes.get('/my', ordersController.listMyOrders);
ordersRoutes.get(
  '/:orderId',
  validateRequest({ params: orderParamsSchema }),
  ordersController.getOrder
);
