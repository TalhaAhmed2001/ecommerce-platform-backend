import { AppError } from '../../shared/errors/AppError.js';
import { asyncHandler } from '../../shared/utils/asyncHandler.js';
import * as ordersService from './orders.service.js';
import type { CheckoutInput, OrderParams } from './orders.validation.js';

const requireUser = (user: Express.Request['user']) => {
  if (!user) {
    throw new AppError('Authentication required', 401);
  }
  return user;
};

export const checkout = asyncHandler(async (req, res) => {
  const user = requireUser(req.user);
  const order = await ordersService.checkout(user.id, req.body as CheckoutInput);
  res.status(201).json({ order, payment: order.payment });
});

export const listMyOrders = asyncHandler(async (req, res) => {
  const user = requireUser(req.user);
  const orders = await ordersService.listMyOrders(user.id);
  res.status(200).json({ orders });
});

export const getOrder = asyncHandler(async (req, res) => {
  const user = requireUser(req.user);
  const params = req.params as OrderParams;
  const order = await ordersService.getOrder(params.orderId, user);
  res.status(200).json({ order });
});
