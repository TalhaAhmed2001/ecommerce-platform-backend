import { UserStatus } from '@prisma/client';
import type { RequestHandler } from 'express';
import { prisma } from '../db/prisma.js';
import { AppError } from '../errors/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const validateCurrentUser: RequestHandler = asyncHandler(async (req, _res, next) => {
  if (!req.user) {
    throw new AppError('Authentication required', 401);
  }

  const user = await prisma.user.findUnique({ where: { id: req.user.id } });
  if (!user) {
    throw new AppError('Authentication required', 401);
  }
  if (user.status === UserStatus.DISABLED) {
    throw new AppError('User account is disabled', 403);
  }
  if (user.role !== req.user.role) {
    throw new AppError('Session permissions changed. Please log in again.', 401);
  }

  req.user.role = user.role;
  next();
});
