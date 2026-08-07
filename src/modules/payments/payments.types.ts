import type { PaymentProvider, PaymentStatus, Prisma } from '@prisma/client';
import { toOrderDto, type OrderDto } from '../orders/orders.types.js';

export type PaymentWithOrder = Prisma.PaymentGetPayload<{
  include: {
    order: { include: { items: true; payment: true } };
  };
}>;

export type PaymentDto = {
  id: string;
  orderId: string;
  status: PaymentStatus;
  amountCents: number;
  provider: PaymentProvider;
  providerReference: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type PaymentResultDto = {
  payment: PaymentDto;
  order: OrderDto;
};

export const toPaymentResultDto = (payment: PaymentWithOrder): PaymentResultDto => ({
  payment: {
    id: payment.id,
    orderId: payment.orderId,
    status: payment.status,
    amountCents: payment.amountCents,
    provider: payment.provider,
    providerReference: payment.providerReference,
    createdAt: payment.createdAt,
    updatedAt: payment.updatedAt
  },
  order: toOrderDto(payment.order)
});
