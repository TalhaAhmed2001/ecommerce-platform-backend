import {
  type InventoryItem,
  type InventoryReservation,
  type Prisma,
  type Product,
  ProductStatus,
  ReservationStatus
} from '@prisma/client';
import { prisma } from '../../shared/db/prisma.js';

export type TransactionClient = Prisma.TransactionClient;

export type InventoryWithReservations = Prisma.InventoryItemGetPayload<{
  include: { reservations: true };
}>;

export const findProductById = (productId: string): Promise<Product | null> => {
  return prisma.product.findUnique({ where: { id: productId } });
};

export const upsertInventory = (
  productId: string,
  availableQty: number
): Promise<InventoryItem> => {
  return prisma.inventoryItem.upsert({
    where: { productId },
    create: { productId, availableQty },
    update: { availableQty }
  });
};

export const findPublicInventoryByProductId = (
  productId: string
): Promise<InventoryItem | null> => {
  return prisma.inventoryItem.findFirst({
    where: {
      productId,
      product: { status: ProductStatus.ACTIVE }
    }
  });
};

export const findInventoryWithReservations = (
  productId: string
): Promise<InventoryWithReservations | null> => {
  return prisma.inventoryItem.findUnique({
    where: { productId },
    include: {
      reservations: {
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]
      }
    }
  });
};

export const transaction = <T>(
  operation: (client: TransactionClient) => Promise<T>
): Promise<T> => prisma.$transaction(operation);

export const findInventoryForReservation = (
  client: TransactionClient,
  productId: string
): Promise<InventoryItem | null> => {
  return client.inventoryItem.findUnique({ where: { productId } });
};

export const reserveAvailableStock = (
  client: TransactionClient,
  inventoryItemId: string,
  quantity: number
): Promise<Prisma.BatchPayload> => {
  return client.inventoryItem.updateMany({
    where: {
      id: inventoryItemId,
      availableQty: { gte: quantity }
    },
    data: {
      availableQty: { decrement: quantity },
      reservedQty: { increment: quantity }
    }
  });
};

export const createReservation = (
  client: TransactionClient,
  inventoryItemId: string,
  quantity: number,
  expiresAt: Date
): Promise<InventoryReservation> => {
  return client.inventoryReservation.create({
    data: {
      inventoryItemId,
      quantity,
      expiresAt,
      status: ReservationStatus.ACTIVE
    }
  });
};

export const findReservation = (
  client: TransactionClient,
  reservationId: string
): Promise<InventoryReservation | null> => {
  return client.inventoryReservation.findUnique({ where: { id: reservationId } });
};

export const findExpiredActiveReservations = (
  client: TransactionClient,
  inventoryItemId: string,
  expiresAtOrBefore: Date
): Promise<InventoryReservation[]> => {
  return client.inventoryReservation.findMany({
    where: {
      inventoryItemId,
      status: ReservationStatus.ACTIVE,
      expiresAt: { lte: expiresAtOrBefore }
    },
    orderBy: { id: 'asc' }
  });
};

export const transitionActiveReservation = (
  client: TransactionClient,
  reservationId: string,
  status: Exclude<ReservationStatus, 'ACTIVE'>,
  expiration: {
    expiresAtOrBefore?: Date;
    expiresAfter?: Date;
  } = {}
): Promise<Prisma.BatchPayload> => {
  return client.inventoryReservation.updateMany({
    where: {
      id: reservationId,
      status: ReservationStatus.ACTIVE,
      ...(expiration.expiresAtOrBefore
        ? { expiresAt: { lte: expiration.expiresAtOrBefore } }
        : {}),
      ...(expiration.expiresAfter
        ? { expiresAt: { gt: expiration.expiresAfter } }
        : {})
    },
    data: { status }
  });
};

export const removeReservedStock = (
  client: TransactionClient,
  inventoryItemId: string,
  quantity: number,
  restoreAvailable: boolean
): Promise<Prisma.BatchPayload> => {
  return client.inventoryItem.updateMany({
    where: {
      id: inventoryItemId,
      reservedQty: { gte: quantity }
    },
    data: {
      reservedQty: { decrement: quantity },
      ...(restoreAvailable ? { availableQty: { increment: quantity } } : {})
    }
  });
};

export const getReservation = (
  client: TransactionClient,
  reservationId: string
): Promise<InventoryReservation> => {
  return client.inventoryReservation.findUniqueOrThrow({ where: { id: reservationId } });
};
