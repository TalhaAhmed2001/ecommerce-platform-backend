import { Router } from 'express';
import { authMiddleware } from '../../shared/middleware/authMiddleware.js';
import { validateCurrentUser } from '../../shared/middleware/validateCurrentUser.js';
import { validateRequest } from '../../shared/middleware/validateRequest.js';
import * as paymentsController from './payments.controller.js';
import { paymentParamsSchema } from './payments.validation.js';

export const paymentsRoutes = Router();

paymentsRoutes.use(authMiddleware, validateCurrentUser);
paymentsRoutes.post(
  '/:paymentId/succeed',
  validateRequest({ params: paymentParamsSchema }),
  paymentsController.succeedPayment
);
paymentsRoutes.post(
  '/:paymentId/fail',
  validateRequest({ params: paymentParamsSchema }),
  paymentsController.failPayment
);
