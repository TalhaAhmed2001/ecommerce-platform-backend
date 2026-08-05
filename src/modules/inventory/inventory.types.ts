import type {
  InventoryItem,
  InventoryReservation,
  ReservationStatus
} from '@prisma/client';

export type InventoryReservationDto = {
  id: string;
  inventoryItemId: string;
  quantity: number;
  status: ReservationStatus;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
};

export type InventoryItemDto = {
  id: string;
  productId: string;
  availableQty: number;
  reservedQty: number;
  createdAt: Date;
  updatedAt: Date;
};

export type AdminInventoryDto = InventoryItemDto & {
  reservations: InventoryReservationDto[];
};

export type PublicInventoryDto = Pick<InventoryItemDto, 'productId' | 'availableQty'>;

export const toInventoryItemDto = (item: InventoryItem): InventoryItemDto => ({
  id: item.id,
  productId: item.productId,
  availableQty: item.availableQty,
  reservedQty: item.reservedQty,
  createdAt: item.createdAt,
  updatedAt: item.updatedAt
});

export const toReservationDto = (
  reservation: InventoryReservation
): InventoryReservationDto => ({
  id: reservation.id,
  inventoryItemId: reservation.inventoryItemId,
  quantity: reservation.quantity,
  status: reservation.status,
  expiresAt: reservation.expiresAt,
  createdAt: reservation.createdAt,
  updatedAt: reservation.updatedAt
});
