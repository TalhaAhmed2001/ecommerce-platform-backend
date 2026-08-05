import { UserStatus, type UserRole } from '@prisma/client';
import type { RequestHandler } from 'express';
import { prisma } from '../db/prisma.js';
import { AppError } from '../errors/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const authorizeRoles =
  (...roles: UserRole[]): RequestHandler =>
  asyncHandler(async (req, _res, next) => {
    if (!req.user) {
      next(new AppError('Authentication required', 401));
      return;
    }

    if (!roles.includes(req.user.role)) {
      next(new AppError('Forbidden', 403));
      return;
    }

    const user = await prisma.user.findUnique({
      where: { id: req.user.id }
    });

    if (!user) {
      next(new AppError('Authentication required', 401));
      return;
    }

    if (user.status === UserStatus.DISABLED) {
      next(new AppError('User account is disabled', 403));
      return;
    }

    if (!roles.includes(user.role)) {
      next(new AppError('Forbidden', 403));
      return;
    }

    req.user.role = user.role;
    next();
  });
