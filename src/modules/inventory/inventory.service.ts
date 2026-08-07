import { ReservationStatus } from '@prisma/client';
import { AppError } from '../../shared/errors/AppError.js';
import * as inventoryRepository from './inventory.repository.js';
import {
  toInventoryItemDto,
  toReservationDto,
  type AdminInventoryDto,
  type InventoryItemDto,
  type PublicInventoryDto
} from './inventory.types.js';
import type { SetInventoryInput } from './inventory.validation.js';

export const setInventory = async (
  productId: string,
  input: SetInventoryInput
): Promise<InventoryItemDto> => {
  const product = await inventoryRepository.findProductById(productId);
  if (!product) {
    throw new AppError('Product not found', 404);
  }

  const inventory = await inventoryRepository.upsertInventory(productId, input.availableQty);
  return toInventoryItemDto(inventory);
};

export const getAdminInventory = async (productId: string): Promise<AdminInventoryDto> => {
  const inventory = await inventoryRepository.findInventoryWithReservations(productId);
  if (!inventory) {
    throw new AppError('Inventory not found', 404);
  }

  return {
    ...toInventoryItemDto(inventory),
    reservations: inventory.reservations.map(toReservationDto)
  };
};

export const getPublicInventory = async (productId: string): Promise<PublicInventoryDto> => {
  const inventory = await inventoryRepository.findPublicInventoryByProductId(productId);
  if (!inventory) {
    throw new AppError('Inventory not found', 404);
  }

  return {
    productId: inventory.productId,
    availableQty: inventory.availableQty
  };
};

const reclaimExpiredReservations = async (
  client: inventoryRepository.TransactionClient,
  inventoryItemId: string,
  now: Date
): Promise<void> => {
  const expiredReservations = await inventoryRepository.findExpiredActiveReservations(
    client,
    inventoryItemId,
    now
  );
  let reclaimedQuantity = 0;

  for (const reservation of expiredReservations) {
    const transitioned = await inventoryRepository.transitionActiveReservation(
      client,
      reservation.id,
      ReservationStatus.EXPIRED,
      { expiresAtOrBefore: now }
    );

    if (transitioned.count === 0) {
      continue;
    }

    reclaimedQuantity += reservation.quantity;
  }

  if (reclaimedQuantity === 0) {
    return;
  }

  const stockUpdated = await inventoryRepository.removeReservedStock(
    client,
    inventoryItemId,
    reclaimedQuantity,
    true
  );
  if (stockUpdated.count !== 1) {
    throw new AppError('Inventory reservation quantities are inconsistent', 409);
  }
};

export const reserveInventoryInTransaction = async (
  client: inventoryRepository.TransactionClient,
  input: { productId: string; quantity: number },
  expiresAt: Date
) => {
  const inventory = await inventoryRepository.findInventoryForReservation(client, input.productId);
  if (!inventory) {
    throw new AppError('Inventory not found', 404);
  }

  await reclaimExpiredReservations(client, inventory.id, new Date());

  const reserved = await inventoryRepository.reserveAvailableStock(
    client,
    inventory.id,
    input.quantity
  );
  if (reserved.count !== 1) {
    throw new AppError('Insufficient available inventory', 409);
  }

  return inventoryRepository.createReservation(
    client,
    inventory.id,
    input.quantity,
    expiresAt
  );
};

const transitionReservationInTransaction = async (
  client: inventoryRepository.TransactionClient,
  reservationId: string,
  nextStatus: Exclude<ReservationStatus, 'ACTIVE'>,
  restoreAvailable: boolean,
  expirationRule: 'none' | 'expired' | 'unexpired' = 'none',
  evaluatedAt = new Date()
) => {
  const existing = await inventoryRepository.findReservation(client, reservationId);
  if (!existing) {
    throw new AppError('Reservation not found', 404);
  }
  if (existing.status !== ReservationStatus.ACTIVE) {
    throw new AppError('Reservation is not active', 409);
  }

  if (expirationRule === 'expired' && existing.expiresAt > evaluatedAt) {
    throw new AppError('Reservation has not expired', 409);
  }
  if (expirationRule === 'unexpired' && existing.expiresAt <= evaluatedAt) {
    throw new AppError('Reservation has expired', 409);
  }

  const transitioned = await inventoryRepository.transitionActiveReservation(
    client,
    reservationId,
    nextStatus,
    {
      expiresAtOrBefore: expirationRule === 'expired' ? evaluatedAt : undefined,
      expiresAfter: expirationRule === 'unexpired' ? evaluatedAt : undefined
    }
  );
  if (transitioned.count !== 1) {
    throw new AppError(
      expirationRule === 'unexpired'
        ? 'Reservation has expired or is not active'
        : 'Reservation is not active',
      409
    );
  }

  const stockUpdated = await inventoryRepository.removeReservedStock(
    client,
    existing.inventoryItemId,
    existing.quantity,
    restoreAvailable
  );
  if (stockUpdated.count !== 1) {
    throw new AppError('Inventory reservation quantities are inconsistent', 409);
  }

  return inventoryRepository.getReservation(client, reservationId);
};

export const commitReservationsInTransaction = async (
  client: inventoryRepository.TransactionClient,
  reservationIds: string[],
  evaluatedAt: Date
): Promise<void> => {
  for (const reservationId of reservationIds) {
    await transitionReservationInTransaction(
      client,
      reservationId,
      ReservationStatus.COMMITTED,
      false,
      'unexpired',
      evaluatedAt
    );
  }
};

export const releaseReservationsInTransaction = async (
  client: inventoryRepository.TransactionClient,
  reservationIds: string[]
): Promise<void> => {
  for (const reservationId of reservationIds) {
    await transitionReservationInTransaction(
      client,
      reservationId,
      ReservationStatus.RELEASED,
      true
    );
  }
};

export const areReservationsElapsedInTransaction = async (
  client: inventoryRepository.TransactionClient,
  reservationIds: string[],
  now: Date
): Promise<boolean> => {
  if (reservationIds.length === 0) {
    throw new AppError('Order inventory reservations are incomplete', 409);
  }

  for (const reservationId of reservationIds) {
    const reservation = await inventoryRepository.findReservation(client, reservationId);
    if (!reservation) {
      throw new AppError('Order inventory reservations are incomplete', 409);
    }
    if (reservation.status === ReservationStatus.EXPIRED) {
      continue;
    }
    if (reservation.status !== ReservationStatus.ACTIVE) {
      return false;
    }
    if (reservation.expiresAt > now) {
      return false;
    }
  }

  return true;
};

export const expireElapsedReservationsInTransaction = async (
  client: inventoryRepository.TransactionClient,
  reservationIds: string[],
  now: Date
): Promise<void> => {
  for (const reservationId of reservationIds) {
    const reservation = await inventoryRepository.findReservation(client, reservationId);
    if (!reservation) {
      throw new AppError('Order inventory reservations are incomplete', 409);
    }
    if (reservation.status === ReservationStatus.EXPIRED) {
      continue;
    }
    if (reservation.status !== ReservationStatus.ACTIVE || reservation.expiresAt > now) {
      throw new AppError('Order inventory reservations cannot be expired', 409);
    }

    const transitioned = await inventoryRepository.transitionActiveReservation(
      client,
      reservationId,
      ReservationStatus.EXPIRED,
      { expiresAtOrBefore: now }
    );
    if (transitioned.count === 0) {
      const current = await inventoryRepository.findReservation(client, reservationId);
      if (current?.status === ReservationStatus.EXPIRED) {
        continue;
      }
      throw new AppError('Order inventory reservations cannot be expired', 409);
    }

    const stockUpdated = await inventoryRepository.removeReservedStock(
      client,
      reservation.inventoryItemId,
      reservation.quantity,
      true
    );
    if (stockUpdated.count !== 1) {
      throw new AppError('Inventory reservation quantities are inconsistent', 409);
    }
  }
};
