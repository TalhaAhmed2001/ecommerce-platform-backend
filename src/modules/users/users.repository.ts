import type { Prisma, RefreshSession, User } from '@prisma/client';
import { UserRole, UserStatus } from '@prisma/client';
import { prisma } from '../../shared/db/prisma.js';

export const findUserByEmail = (email: string): Promise<User | null> => {
  return prisma.user.findUnique({ where: { email } });
};

export const findUserById = (id: string): Promise<User | null> => {
  return prisma.user.findUnique({ where: { id } });
};

export const createUser = (data: { email: string; passwordHash: string }): Promise<User> => {
  return prisma.user.create({
    data: {
      email: data.email,
      passwordHash: data.passwordHash,
      role: UserRole.CUSTOMER,
      status: UserStatus.ACTIVE
    }
  });
};

export const createRefreshSession = (data: {
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  tx?: Prisma.TransactionClient;
}): Promise<RefreshSession> => {
  const { tx, ...sessionData } = data;
  const client = tx ?? prisma;

  return client.refreshSession.create({ data: sessionData });
};

export const updateRefreshSessionTokenHash = (data: {
  sessionId: string;
  tokenHash: string;
  tx?: Prisma.TransactionClient;
}): Promise<RefreshSession> => {
  const client = data.tx ?? prisma;

  return client.refreshSession.update({
    where: { id: data.sessionId },
    data: { tokenHash: data.tokenHash }
  });
};

export const findRefreshSessionById = (
  id: string
): Promise<(RefreshSession & { user: User }) | null> => {
  return prisma.refreshSession.findUnique({
    where: { id },
    include: { user: true }
  });
};

export const revokeActiveRefreshSession = async (
  sessionId: string,
  tx?: Prisma.TransactionClient
): Promise<boolean> => {
  const client = tx ?? prisma;
  const result = await client.refreshSession.updateMany({
    where: {
      id: sessionId,
      revokedAt: null
    },
    data: { revokedAt: new Date() }
  });

  return result.count === 1;
};

export const revokeRefreshSessionIfActive = async (sessionId: string): Promise<void> => {
  await prisma.refreshSession.updateMany({
    where: {
      id: sessionId,
      revokedAt: null
    },
    data: { revokedAt: new Date() }
  });
};
