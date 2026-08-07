import type {
  OrderStatus,
  PaymentProvider,
  PaymentStatus,
  Prisma
} from '@prisma/client';

export type OrderWithDetails = Prisma.OrderGetPayload<{
  include: { items: true; payment: true };
}>;

export type OrderItemDto = {
  id: string;
  productId: string;
  productName: string;
  unitPriceCents: number;
  quantity: number;
  lineTotalCents: number;
  reservationId: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type OrderPaymentDto = {
  id: string;
  status: PaymentStatus;
  amountCents: number;
  provider: PaymentProvider;
  providerReference: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type OrderDto = {
  id: string;
  userId: string;
  status: OrderStatus;
  subtotalCents: number;
  totalCents: number;
  createdAt: Date;
  updatedAt: Date;
  items: OrderItemDto[];
  payment: OrderPaymentDto | null;
};

export const toOrderDto = (order: OrderWithDetails): OrderDto => ({
  id: order.id,
  userId: order.userId,
  status: order.status,
  subtotalCents: order.subtotalCents,
  totalCents: order.totalCents,
  createdAt: order.createdAt,
  updatedAt: order.updatedAt,
  items: order.items.map((item) => ({
    id: item.id,
    productId: item.productId,
    productName: item.productName,
    unitPriceCents: item.unitPriceCents,
    quantity: item.quantity,
    lineTotalCents: item.lineTotalCents,
    reservationId: item.reservationId,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt
  })),
  payment: order.payment
    ? {
        id: order.payment.id,
        status: order.payment.status,
        amountCents: order.payment.amountCents,
        provider: order.payment.provider,
        providerReference: order.payment.providerReference,
        createdAt: order.payment.createdAt,
        updatedAt: order.payment.updatedAt
      }
    : null
});
