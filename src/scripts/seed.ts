import { PrismaClient, ProductStatus, UserRole, UserStatus } from '@prisma/client';
import dotenv from 'dotenv';
import { z } from 'zod';
import { hashPassword } from '../shared/security/password.js';

dotenv.config();

const seedEnvSchema = z.object({
  ADMIN_EMAIL: z.string().email().transform((email) => email.toLowerCase()),
  ADMIN_PASSWORD: z.string().min(8),
  CUSTOMER_EMAIL: z.string().email().transform((email) => email.toLowerCase()).optional(),
  CUSTOMER_PASSWORD: z.string().min(8).optional()
}).superRefine((value, ctx) => {
  if (Boolean(value.CUSTOMER_EMAIL) !== Boolean(value.CUSTOMER_PASSWORD)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['CUSTOMER_EMAIL'],
      message: 'CUSTOMER_EMAIL and CUSTOMER_PASSWORD must be provided together'
    });
  }
  if (value.CUSTOMER_EMAIL === value.ADMIN_EMAIL) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['CUSTOMER_EMAIL'],
      message: 'Customer and administrator emails must be different'
    });
  }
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
  const { ADMIN_EMAIL, ADMIN_PASSWORD, CUSTOMER_EMAIL, CUSTOMER_PASSWORD } =
    seedEnvSchema.parse(process.env);
  const passwordHash = await hashPassword(ADMIN_PASSWORD);
  const customerPasswordHash = CUSTOMER_PASSWORD ? await hashPassword(CUSTOMER_PASSWORD) : undefined;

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

    if (CUSTOMER_EMAIL && customerPasswordHash) {
      const customer = await tx.user.upsert({
        where: { email: CUSTOMER_EMAIL },
        update: {},
        create: {
          email: CUSTOMER_EMAIL,
          passwordHash: customerPasswordHash,
          role: UserRole.CUSTOMER,
          status: UserStatus.ACTIVE
        }
      });

      if (customer.role !== UserRole.CUSTOMER) {
        throw new Error('CUSTOMER_EMAIL belongs to a non-customer account');
      }
    }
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
  if (CUSTOMER_EMAIL) {
    console.log(`Customer seed account: ${CUSTOMER_EMAIL}`);
  }
};

seedDatabase()
  .catch((error: unknown) => {
    console.error('Could not seed database:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
