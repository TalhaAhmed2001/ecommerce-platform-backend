import { type Prisma, type UserRole, UserStatus } from '@prisma/client';
import { env } from '../../shared/config/env.js';
import { prisma } from '../../shared/db/prisma.js';
import { AppError } from '../../shared/errors/AppError.js';
import { hashPassword, hashToken, verifyPassword, verifyTokenHash } from '../../shared/security/password.js';
import {
  createAccessToken,
  createOpaqueToken,
  createRefreshToken,
  parseDurationMs,
  verifyRefreshToken
} from '../../shared/security/tokens.js';
import {
  createRefreshSession,
  createUser,
  findRefreshSessionById,
  findUserByEmail,
  findUserById,
  revokeActiveRefreshSession,
  revokeRefreshSessionIfActive,
  updateRefreshSessionTokenHash
} from '../users/users.repository.js';
import { toSafeUser, type SafeUser } from '../users/users.types.js';
import type { AuthCredentialsInput } from './auth.validation.js';

type AuthResult = {
  user: SafeUser;
  accessToken: string;
  refreshToken: string;
};

const createTokenPair = async (user: { id: string; role: SafeUser['role'] }, tx?: Prisma.TransactionClient): Promise<{
  accessToken: string;
  refreshToken: string;
}> => {
  const placeholderHash = await hashToken(createOpaqueToken());
  const expiresAt = new Date(Date.now() + parseDurationMs(env.REFRESH_TOKEN_EXPIRES_IN));
  const session = await createRefreshSession({
    userId: user.id,
    tokenHash: placeholderHash,
    expiresAt,
    tx
  });

  const refreshToken = createRefreshToken(user.id, session.id);
  const tokenHash = await hashToken(refreshToken);
  await updateRefreshSessionTokenHash({
    sessionId: session.id,
    tokenHash,
    tx
  });

  return {
    accessToken: createAccessToken(user),
    refreshToken
  };
};

export const register = async (input: AuthCredentialsInput): Promise<AuthResult> => {
  const existingUser = await findUserByEmail(input.email);
  if (existingUser) {
    throw new AppError('Email is already registered', 409);
  }

  const passwordHash = await hashPassword(input.password);
  const user = await createUser({
    email: input.email,
    passwordHash
  });

  const tokens = await createTokenPair(user);

  return {
    user: toSafeUser(user),
    ...tokens
  };
};

export const login = async (input: AuthCredentialsInput): Promise<AuthResult> => {
  const user = await findUserByEmail(input.email);
  if (!user) {
    throw new AppError('Invalid email or password', 401);
  }

  const passwordMatches = await verifyPassword(input.password, user.passwordHash);
  if (!passwordMatches) {
    throw new AppError('Invalid email or password', 401);
  }

  if (user.status === UserStatus.DISABLED) {
    throw new AppError('User account is disabled', 403);
  }

  const tokens = await createTokenPair(user);

  return {
    user: toSafeUser(user),
    ...tokens
  };
};

export const refresh = async (refreshToken: string): Promise<AuthResult> => {
  const payload = verifyRefreshToken(refreshToken);
  const session = await findRefreshSessionById(payload.sessionId);

  if (!session || session.userId !== payload.sub) {
    throw new AppError('Invalid refresh token', 401);
  }

  const tokenMatches = await verifyTokenHash(refreshToken, session.tokenHash);
  const isExpired = session.expiresAt.getTime() <= Date.now();
  if (!tokenMatches || session.revokedAt || isExpired) {
    throw new AppError('Invalid refresh token', 401);
  }

  if (session.user.status === UserStatus.DISABLED) {
    throw new AppError('User account is disabled', 403);
  }

  const tokens = await prisma.$transaction(async (tx) => {
    const revoked = await revokeActiveRefreshSession(session.id, tx);
    if (!revoked) {
      throw new AppError('Invalid refresh token', 401);
    }

    return createTokenPair(session.user, tx);
  });

  return {
    user: toSafeUser(session.user),
    ...tokens
  };
};

export const logout = async (refreshToken?: string): Promise<void> => {
  if (!refreshToken) {
    return;
  }

  try {
    const payload = verifyRefreshToken(refreshToken);
    await revokeRefreshSessionIfActive(payload.sessionId);
  } catch (_error) {
    return;
  }
};

export const getCurrentUser = async (userId: string, tokenRole: UserRole): Promise<SafeUser> => {
  const user = await findUserById(userId);
  if (!user) {
    throw new AppError('User not found', 401);
  }

  if (user.status === UserStatus.DISABLED) {
    throw new AppError('User account is disabled', 403);
  }

  if (user.role !== tokenRole) {
    throw new AppError('Session permissions changed. Please log in again.', 401);
  }

  return toSafeUser(user);
};
