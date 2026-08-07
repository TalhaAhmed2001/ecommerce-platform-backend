import {
  OrderStatus,
  PaymentProvider,
  PaymentStatus,
  type Prisma,
  type Product
} from '@prisma/client';
import { prisma } from '../../shared/db/prisma.js';
import type { OrderWithDetails } from './orders.types.js';

export type TransactionClient = Prisma.TransactionClient;

type CheckoutOrderItem = {
  productId: string;
  productName: string;
  unitPriceCents: number;
  quantity: number;
  lineTotalCents: number;
  reservationId: string;
};

const orderDetails = {
  items: { orderBy: { productId: 'asc' as const } },
  payment: true
};

export const transaction = <T>(
  operation: (client: TransactionClient) => Promise<T>
): Promise<T> => prisma.$transaction(operation);

export const findProductById = (
  client: TransactionClient,
  productId: string
): Promise<Product | null> => client.product.findUnique({ where: { id: productId } });

export const createCheckoutOrder = (
  client: TransactionClient,
  userId: string,
  totalCents: number,
  items: CheckoutOrderItem[]
): Promise<OrderWithDetails> => {
  return client.order.create({
    data: {
      userId,
      status: OrderStatus.PAYMENT_PENDING,
      subtotalCents: totalCents,
      totalCents,
      items: { create: items },
      payment: {
        create: {
          status: PaymentStatus.PENDING,
          amountCents: totalCents,
          provider: PaymentProvider.FAKE
        }
      }
    },
    include: orderDetails
  });
};

export const listOrdersByUserId = (userId: string): Promise<OrderWithDetails[]> => {
  return prisma.order.findMany({
    where: { userId },
    include: orderDetails,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]
  });
};

export const findOrderById = (orderId: string): Promise<OrderWithDetails | null> => {
  return prisma.order.findUnique({
    where: { id: orderId },
    include: orderDetails
  });
};

export const findOrderByIdInTransaction = (
  client: TransactionClient,
  orderId: string
): Promise<OrderWithDetails | null> => {
  return client.order.findUnique({
    where: { id: orderId },
    include: orderDetails
  });
};

export const failPendingPayment = (
  client: TransactionClient,
  orderId: string
): Promise<Prisma.BatchPayload> => {
  return client.payment.updateMany({
    where: { orderId, status: PaymentStatus.PENDING },
    data: { status: PaymentStatus.FAILED }
  });
};

export const expirePendingOrder = (
  client: TransactionClient,
  orderId: string
): Promise<Prisma.BatchPayload> => {
  return client.order.updateMany({
    where: { id: orderId, status: OrderStatus.PAYMENT_PENDING },
    data: { status: OrderStatus.EXPIRED }
  });
};
