import {
  OrderStatus,
  PaymentStatus,
  UserRole,
  type UserRole as UserRoleType
} from '@prisma/client';
import { AppError } from '../../shared/errors/AppError.js';
import {
  commitReservationsInTransaction,
  releaseReservationsInTransaction
} from '../inventory/inventory.service.js';
import { expirePendingOrderInTransaction } from '../orders/orders.service.js';
import * as paymentsRepository from './payments.repository.js';
import { toPaymentResultDto, type PaymentResultDto } from './payments.types.js';

type TerminalPaymentStatus = Exclude<PaymentStatus, 'PENDING'>;
type TerminalOrderStatus = typeof OrderStatus.CONFIRMED | typeof OrderStatus.FAILED;

const assertPaymentAccess = (
  userId: string,
  userRole: UserRoleType,
  orderUserId: string
): void => {
  if (orderUserId !== userId && userRole !== UserRole.ADMIN) {
    throw new AppError('Forbidden', 403);
  }
};

const processPayment = async (
  paymentId: string,
  actor: { id: string; role: UserRoleType },
  paymentStatus: TerminalPaymentStatus,
  orderStatus: TerminalOrderStatus
): Promise<PaymentResultDto> => {
  const result = await paymentsRepository.transaction(async (client) => {
    const evaluatedAt = new Date();
    let existing = await paymentsRepository.findPaymentById(client, paymentId);
    if (!existing) {
      throw new AppError('Payment not found', 404);
    }

    assertPaymentAccess(actor.id, actor.role, existing.order.userId);

    const orderExpired = await expirePendingOrderInTransaction(
      client,
      existing.order,
      evaluatedAt
    );
    if (orderExpired) {
      const expiredPayment = await paymentsRepository.findPaymentById(client, paymentId);
      if (!expiredPayment) {
        throw new AppError('Payment not found', 404);
      }
      return { payment: expiredPayment, orderExpired: true };
    }

    if (existing.status === paymentStatus && existing.order.status === orderStatus) {
      return { payment: existing, orderExpired: false };
    }
    if (
      paymentStatus === PaymentStatus.FAILED &&
      existing.status === PaymentStatus.FAILED &&
      existing.order.status === OrderStatus.EXPIRED
    ) {
      return { payment: existing, orderExpired: true };
    }
    if (
      existing.status !== PaymentStatus.PENDING ||
      existing.order.status !== OrderStatus.PAYMENT_PENDING
    ) {
      throw new AppError('Payment cannot be transitioned from its current state', 409);
    }

    const claimed = await paymentsRepository.transitionPendingPayment(
      client,
      paymentId,
      paymentStatus
    );
    if (claimed.count !== 1) {
      existing = await paymentsRepository.findPaymentById(client, paymentId);
      if (
        existing &&
        existing.status === paymentStatus &&
        existing.order.status === orderStatus
      ) {
        return { payment: existing, orderExpired: false };
      }
      throw new AppError('Payment cannot be transitioned from its current state', 409);
    }

    const orderTransitioned = await paymentsRepository.transitionPendingOrder(
      client,
      existing.orderId,
      orderStatus
    );
    if (orderTransitioned.count !== 1) {
      throw new AppError('Order cannot be transitioned from its current state', 409);
    }

    const reservationIds = existing.order.items.map((item) => item.reservationId);
    if (reservationIds.some((reservationId) => reservationId === null)) {
      throw new AppError('Order inventory reservations are incomplete', 409);
    }

    const linkedReservationIds = reservationIds as string[];
    if (paymentStatus === PaymentStatus.SUCCEEDED) {
      await commitReservationsInTransaction(client, linkedReservationIds, evaluatedAt);
    } else {
      await releaseReservationsInTransaction(client, linkedReservationIds);
    }

    const updated = await paymentsRepository.findPaymentById(client, paymentId);
    if (!updated) {
      throw new AppError('Payment not found', 404);
    }
    return { payment: updated, orderExpired: false };
  });

  if (result.orderExpired && paymentStatus === PaymentStatus.SUCCEEDED) {
    throw new AppError('Payment reservation has expired', 409);
  }

  return toPaymentResultDto(result.payment);
};

export const succeedPayment = (
  paymentId: string,
  actor: { id: string; role: UserRoleType }
): Promise<PaymentResultDto> => {
  return processPayment(
    paymentId,
    actor,
    PaymentStatus.SUCCEEDED,
    OrderStatus.CONFIRMED
  );
};

export const failPayment = (
  paymentId: string,
  actor: { id: string; role: UserRoleType }
): Promise<PaymentResultDto> => {
  return processPayment(paymentId, actor, PaymentStatus.FAILED, OrderStatus.FAILED);
};
