import { AppError } from '../../shared/errors/AppError.js';
import { asyncHandler } from '../../shared/utils/asyncHandler.js';
import * as paymentsService from './payments.service.js';
import type { PaymentParams } from './payments.validation.js';

const requireUser = (user: Express.Request['user']) => {
  if (!user) {
    throw new AppError('Authentication required', 401);
  }
  return user;
};

export const succeedPayment = asyncHandler(async (req, res) => {
  const user = requireUser(req.user);
  const params = req.params as PaymentParams;
  const result = await paymentsService.succeedPayment(params.paymentId, user);
  res.status(200).json(result);
});

export const failPayment = asyncHandler(async (req, res) => {
  const user = requireUser(req.user);
  const params = req.params as PaymentParams;
  const result = await paymentsService.failPayment(params.paymentId, user);
  res.status(200).json(result);
});
