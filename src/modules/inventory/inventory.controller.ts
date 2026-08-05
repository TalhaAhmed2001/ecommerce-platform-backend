import { asyncHandler } from '../../shared/utils/asyncHandler.js';
import * as inventoryService from './inventory.service.js';
import type {
  CreateReservationInput,
  InventoryProductParams,
  ReservationParams,
  SetInventoryInput
} from './inventory.validation.js';

export const setInventory = asyncHandler(async (req, res) => {
  const params = req.params as InventoryProductParams;
  const inventory = await inventoryService.setInventory(
    params.productId,
    req.body as SetInventoryInput
  );
  res.status(200).json({ inventory });
});

export const getAdminInventory = asyncHandler(async (req, res) => {
  const params = req.params as InventoryProductParams;
  const inventory = await inventoryService.getAdminInventory(params.productId);
  res.status(200).json({ inventory });
});

export const getPublicInventory = asyncHandler(async (req, res) => {
  const params = req.params as InventoryProductParams;
  const inventory = await inventoryService.getPublicInventory(params.productId);
  res.status(200).json({ inventory });
});

export const reserveInventory = asyncHandler(async (req, res) => {
  const reservation = await inventoryService.reserveInventory(req.body as CreateReservationInput);
  res.status(201).json({ reservation });
});

export const releaseReservation = asyncHandler(async (req, res) => {
  const params = req.params as ReservationParams;
  const reservation = await inventoryService.releaseReservation(params.reservationId);
  res.status(200).json({ reservation });
});

export const commitReservation = asyncHandler(async (req, res) => {
  const params = req.params as ReservationParams;
  const reservation = await inventoryService.commitReservation(params.reservationId);
  res.status(200).json({ reservation });
});

export const expireReservation = asyncHandler(async (req, res) => {
  const params = req.params as ReservationParams;
  const reservation = await inventoryService.expireReservation(params.reservationId);
  res.status(200).json({ reservation });
});
