import {
  OrderStatus,
  PaymentStatus,
  ProductStatus,
  UserRole,
  type UserRole as UserRoleType
} from '@prisma/client';
import { AppError } from '../../shared/errors/AppError.js';
import {
  areReservationsElapsedInTransaction,
  expireElapsedReservationsInTransaction,
  reserveInventoryInTransaction
} from '../inventory/inventory.service.js';
import * as ordersRepository from './orders.repository.js';
import { toOrderDto, type OrderDto, type OrderWithDetails } from './orders.types.js';
import type { CheckoutInput } from './orders.validation.js';

const CHECKOUT_RESERVATION_MINUTES = 15;
const MAX_DATABASE_INT = 2_147_483_647;

export const checkout = async (userId: string, input: CheckoutInput): Promise<OrderDto> => {
  // TODO: Replace lazy order expiration with a scheduled expiration job when needed.
  const expiresAt = new Date(Date.now() + CHECKOUT_RESERVATION_MINUTES * 60_000);
  const checkoutItems = [...input.items].sort((first, second) =>
    first.productId < second.productId ? -1 : first.productId > second.productId ? 1 : 0
  );

  const order = await ordersRepository.transaction(async (client) => {
    const orderItems = [];
    let totalCents = 0;

    for (const item of checkoutItems) {
      const product = await ordersRepository.findProductById(client, item.productId);
      if (!product) {
        throw new AppError('Product not found', 404);
      }
      if (product.status !== ProductStatus.ACTIVE) {
        throw new AppError('Product is not active', 409);
      }

      const reservation = await reserveInventoryInTransaction(client, item, expiresAt);
      const lineTotalCents = product.priceCents * item.quantity;
      totalCents += lineTotalCents;

      if (
        !Number.isSafeInteger(lineTotalCents) ||
        !Number.isSafeInteger(totalCents) ||
        lineTotalCents > MAX_DATABASE_INT ||
        totalCents > MAX_DATABASE_INT
      ) {
        throw new AppError('Order total is too large', 400);
      }

      orderItems.push({
        productId: product.id,
        productName: product.name,
        unitPriceCents: product.priceCents,
        quantity: item.quantity,
        lineTotalCents,
        reservationId: reservation.id
      });
    }

    return ordersRepository.createCheckoutOrder(client, userId, totalCents, orderItems);
  });

  return toOrderDto(order);
};

export const listMyOrders = async (userId: string): Promise<OrderDto[]> => {
  const orders = await ordersRepository.listOrdersByUserId(userId);
  const currentOrders = [];

  for (const order of orders) {
    currentOrders.push(
      order.status === OrderStatus.PAYMENT_PENDING
        ? await reconcileOrderExpiry(order.id)
        : order
    );
  }

  return currentOrders.map(toOrderDto);
};

export const expirePendingOrderInTransaction = async (
  client: ordersRepository.TransactionClient,
  order: OrderWithDetails,
  now = new Date()
): Promise<boolean> => {
  if (
    order.status !== OrderStatus.PAYMENT_PENDING ||
    order.payment?.status !== PaymentStatus.PENDING
  ) {
    return false;
  }

  const reservationIds = order.items.map((item) => item.reservationId);
  if (reservationIds.some((reservationId) => reservationId === null)) {
    throw new AppError('Order inventory reservations are incomplete', 409);
  }

  const linkedReservationIds = reservationIds as string[];
  const reservationsElapsed = await areReservationsElapsedInTransaction(
    client,
    linkedReservationIds,
    now
  );
  if (!reservationsElapsed) {
    return false;
  }

  const paymentTransitioned = await ordersRepository.failPendingPayment(client, order.id);
  if (paymentTransitioned.count !== 1) {
    const current = await ordersRepository.findOrderByIdInTransaction(client, order.id);
    return (
      current?.status === OrderStatus.EXPIRED &&
      current.payment?.status === PaymentStatus.FAILED
    );
  }

  const orderTransitioned = await ordersRepository.expirePendingOrder(client, order.id);
  if (orderTransitioned.count !== 1) {
    throw new AppError('Order cannot be expired from its current state', 409);
  }

  await expireElapsedReservationsInTransaction(client, linkedReservationIds, now);
  return true;
};

const reconcileOrderExpiry = async (
  orderId: string
): Promise<OrderWithDetails> => {
  return ordersRepository.transaction(async (client) => {
    const order = await ordersRepository.findOrderByIdInTransaction(client, orderId);
    if (!order) {
      throw new AppError('Order not found', 404);
    }

    await expirePendingOrderInTransaction(client, order);
    return ordersRepository.findOrderByIdInTransaction(client, orderId).then((current) => {
      if (!current) {
        throw new AppError('Order not found', 404);
      }
      return current;
    });
  });
};

export const getOrder = async (
  orderId: string,
  actor: { id: string; role: UserRoleType }
): Promise<OrderDto> => {
  const existingOrder = await ordersRepository.findOrderById(orderId);
  if (!existingOrder) {
    throw new AppError('Order not found', 404);
  }
  if (existingOrder.userId !== actor.id && actor.role !== UserRole.ADMIN) {
    throw new AppError('Forbidden', 403);
  }

  const order = await reconcileOrderExpiry(orderId);
  return toOrderDto(order);
};
