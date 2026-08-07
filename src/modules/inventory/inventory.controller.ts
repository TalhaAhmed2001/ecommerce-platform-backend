import { asyncHandler } from '../../shared/utils/asyncHandler.js';
import * as inventoryService from './inventory.service.js';
import type { InventoryProductParams, SetInventoryInput } from './inventory.validation.js';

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
