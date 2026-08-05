import { PrismaClient, ProductStatus, UserRole, UserStatus } from '@prisma/client';
import dotenv from 'dotenv';
import { z } from 'zod';
import { hashPassword } from '../shared/security/password.js';

dotenv.config();

const seedEnvSchema = z.object({
  ADMIN_EMAIL: z.string().email().transform((email) => email.toLowerCase()),
  ADMIN_PASSWORD: z.string().min(8)
});

const prisma = new PrismaClient();

const sampleProducts = [
  {
    id: 'seed-product-headphones',
    name: 'Wireless Headphones',
    description: 'Comfortable over-ear headphones for everyday listening.',
    priceCents: 7999,
    availableQty: 12
  },
  {
    id: 'seed-product-keyboard',
    name: 'Mechanical Keyboard',
    description: 'Compact mechanical keyboard with tactile switches.',
    priceCents: 10999,
    availableQty: 8
  },
  {
    id: 'seed-product-mouse',
    name: 'Wireless Mouse',
    description: 'Lightweight wireless mouse with an ergonomic shape.',
    priceCents: 3999,
    availableQty: 20
  }
] as const;

const seedDatabase = async (): Promise<void> => {
  const { ADMIN_EMAIL, ADMIN_PASSWORD } = seedEnvSchema.parse(process.env);
  const passwordHash = await hashPassword(ADMIN_PASSWORD);

  await prisma.$transaction(async (tx) => {
    const existingUser = await tx.user.findUnique({
      where: { email: ADMIN_EMAIL }
    });

    if (existingUser) {
      await tx.refreshSession.updateMany({
        where: {
          userId: existingUser.id,
          revokedAt: null
        },
        data: { revokedAt: new Date() }
      });
    }

    await tx.user.upsert({
      where: { email: ADMIN_EMAIL },
      update: {
        passwordHash,
        role: UserRole.ADMIN,
        status: UserStatus.ACTIVE
      },
      create: {
        email: ADMIN_EMAIL,
        passwordHash,
        role: UserRole.ADMIN,
        status: UserStatus.ACTIVE
      }
    });
  });

  for (const sampleProduct of sampleProducts) {
    const { availableQty, ...productData } = sampleProduct;

    await prisma.product.upsert({
      where: { id: productData.id },
      update: {
        name: productData.name,
        description: productData.description,
        priceCents: productData.priceCents,
        status: ProductStatus.ACTIVE
      },
      create: {
        ...productData,
        status: ProductStatus.ACTIVE
      }
    });

    await prisma.inventoryItem.upsert({
      where: { productId: productData.id },
      update: {},
      create: {
        productId: productData.id,
        availableQty
      }
    });
  }

  console.log(`Seed complete: ${ADMIN_EMAIL} and ${sampleProducts.length} sample products are ready.`);
};

seedDatabase()
  .catch((error: unknown) => {
    console.error('Could not seed database:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
