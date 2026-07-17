import type { RequestHandler } from 'express';
import type { UserRole } from '@prisma/client';
import { AppError } from '../errors/AppError.js';
import { verifyAccessToken } from '../security/tokens.js';

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        role: UserRole;
      };
    }
  }
}

export const authMiddleware: RequestHandler = (req, _res, next) => {
  const token = req.cookies?.accessToken;

  if (typeof token !== 'string') {
    next(new AppError('Authentication required', 401));
    return;
  }

  const payload = verifyAccessToken(token);
  req.user = {
    id: payload.sub,
    role: payload.role
  };

  next();
};
