import type { UserRole, UserStatus } from '@prisma/client';

export type SafeUser = {
  id: string;
  email: string;
  role: UserRole;
  status: UserStatus;
};

export const toSafeUser = (user: {
  id: string;
  email: string;
  role: UserRole;
  status: UserStatus;
}): SafeUser => ({
  id: user.id,
  email: user.email,
  role: user.role,
  status: user.status
});
