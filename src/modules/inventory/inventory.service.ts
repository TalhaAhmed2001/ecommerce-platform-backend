import { ReservationStatus } from '@prisma/client';
import { AppError } from '../../shared/errors/AppError.js';
import * as inventoryRepository from './inventory.repository.js';
import {
  toInventoryItemDto,
  toReservationDto,
  type AdminInventoryDto,
  type InventoryItemDto,
  type InventoryReservationDto,
  type PublicInventoryDto
} from './inventory.types.js';
import type {
  CreateReservationInput,
  SetInventoryInput
} from './inventory.validation.js';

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

export const reserveInventory = async (
  input: CreateReservationInput
): Promise<InventoryReservationDto> => {
  const expiresAt = new Date(Date.now() + input.expiresInMinutes * 60_000);

  const result = await inventoryRepository.transaction(async (client) => {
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
      return { reservation: null };
    }

    const reservation = await inventoryRepository.createReservation(
      client,
      inventory.id,
      input.quantity,
      expiresAt
    );
    return { reservation };
  });

  if (!result.reservation) {
    throw new AppError('Insufficient available inventory', 409);
  }

  return toReservationDto(result.reservation);
};

const transitionReservation = async (
  reservationId: string,
  nextStatus: Exclude<ReservationStatus, 'ACTIVE'>,
  restoreAvailable: boolean,
  expirationRule: 'none' | 'expired' | 'unexpired' = 'none'
): Promise<InventoryReservationDto> => {
  const reservation = await inventoryRepository.transaction(async (client) => {
    const existing = await inventoryRepository.findReservation(client, reservationId);
    if (!existing) {
      throw new AppError('Reservation not found', 404);
    }
    if (existing.status !== ReservationStatus.ACTIVE) {
      throw new AppError('Reservation is not active', 409);
    }

    const now = new Date();
    if (expirationRule === 'expired' && existing.expiresAt > now) {
      throw new AppError('Reservation has not expired', 409);
    }
    if (expirationRule === 'unexpired' && existing.expiresAt <= now) {
      throw new AppError('Reservation has expired', 409);
    }

    const transitioned = await inventoryRepository.transitionActiveReservation(
      client,
      reservationId,
      nextStatus,
      {
        expiresAtOrBefore: expirationRule === 'expired' ? now : undefined,
        expiresAfter: expirationRule === 'unexpired' ? now : undefined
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
  });

  return toReservationDto(reservation);
};

export const releaseReservation = (reservationId: string): Promise<InventoryReservationDto> => {
  return transitionReservation(reservationId, ReservationStatus.RELEASED, true);
};

export const commitReservation = (reservationId: string): Promise<InventoryReservationDto> => {
  return transitionReservation(reservationId, ReservationStatus.COMMITTED, false, 'unexpired');
};

export const expireReservation = (reservationId: string): Promise<InventoryReservationDto> => {
  return transitionReservation(reservationId, ReservationStatus.EXPIRED, true, 'expired');
};
