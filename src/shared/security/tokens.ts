import crypto from 'node:crypto';
import jwt, { type JwtPayload, type SignOptions } from 'jsonwebtoken';
import type { UserRole } from '@prisma/client';
import { env } from '../config/env.js';
import { AppError } from '../errors/AppError.js';

type AccessTokenPayload = JwtPayload & {
  sub: string;
  role: UserRole;
};

type RefreshTokenPayload = JwtPayload & {
  sub: string;
  sessionId: string;
};

const signToken = (payload: object, secret: string, expiresIn: string): string => {
  const options: SignOptions = {
    expiresIn: expiresIn as SignOptions['expiresIn']
  };

  return jwt.sign(payload, secret, options);
};

export const createAccessToken = (user: { id: string; role: UserRole }): string => {
  return signToken({ sub: user.id, role: user.role }, env.ACCESS_TOKEN_SECRET, env.ACCESS_TOKEN_EXPIRES_IN);
};

export const createRefreshToken = (userId: string, sessionId: string): string => {
  return signToken({ sub: userId, sessionId }, env.REFRESH_TOKEN_SECRET, env.REFRESH_TOKEN_EXPIRES_IN);
};

export const verifyAccessToken = (token: string): AccessTokenPayload => {
  try {
    const payload = jwt.verify(token, env.ACCESS_TOKEN_SECRET);
    if (typeof payload === 'string' || typeof payload.sub !== 'string' || typeof payload.role !== 'string') {
      throw new AppError('Invalid access token', 401);
    }

    return payload as AccessTokenPayload;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    throw new AppError('Invalid access token', 401);
  }
};

export const verifyRefreshToken = (token: string): RefreshTokenPayload => {
  try {
    const payload = jwt.verify(token, env.REFRESH_TOKEN_SECRET);
    if (typeof payload === 'string' || typeof payload.sub !== 'string' || typeof payload.sessionId !== 'string') {
      throw new AppError('Invalid refresh token', 401);
    }

    return payload as RefreshTokenPayload;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    throw new AppError('Invalid refresh token', 401);
  }
};

export const createOpaqueToken = (): string => {
  return crypto.randomBytes(32).toString('hex');
};

export const parseDurationMs = (value: string): number => {
  const match = /^(\d+)(ms|s|m|h|d)$/.exec(value);
  if (!match) {
    return Number(value);
  }

  const amount = Number(match[1]);
  const unit = match[2];

  switch (unit) {
    case 'ms':
      return amount;
    case 's':
      return amount * 1000;
    case 'm':
      return amount * 60 * 1000;
    case 'h':
      return amount * 60 * 60 * 1000;
    case 'd':
      return amount * 24 * 60 * 60 * 1000;
    default:
      return amount;
  }
};
