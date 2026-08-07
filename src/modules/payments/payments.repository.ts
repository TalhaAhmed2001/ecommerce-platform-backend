import type { OrderStatus, PaymentStatus, Prisma } from '@prisma/client';
import { prisma } from '../../shared/db/prisma.js';
import type { PaymentWithOrder } from './payments.types.js';

export type TransactionClient = Prisma.TransactionClient;

const paymentDetails = {
  order: {
    include: {
      items: { orderBy: { productId: 'asc' as const } },
      payment: true
    }
  }
};

export const transaction = <T>(
  operation: (client: TransactionClient) => Promise<T>
): Promise<T> => prisma.$transaction(operation);

export const findPaymentById = (
  client: TransactionClient,
  paymentId: string
): Promise<PaymentWithOrder | null> => {
  return client.payment.findUnique({
    where: { id: paymentId },
    include: paymentDetails
  });
};

export const transitionPendingPayment = (
  client: TransactionClient,
  paymentId: string,
  status: Exclude<PaymentStatus, 'PENDING'>
): Promise<Prisma.BatchPayload> => {
  return client.payment.updateMany({
    where: { id: paymentId, status: 'PENDING' },
    data: { status }
  });
};

export const transitionPendingOrder = (
  client: TransactionClient,
  orderId: string,
  status: Exclude<OrderStatus, 'PAYMENT_PENDING'>
): Promise<Prisma.BatchPayload> => {
  return client.order.updateMany({
    where: { id: orderId, status: 'PAYMENT_PENDING' },
    data: { status }
  });
};
