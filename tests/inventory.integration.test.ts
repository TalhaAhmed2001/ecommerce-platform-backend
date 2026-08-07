import { ProductStatus, UserRole, UserStatus } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { app } from '../src/app.js';
import { prisma } from '../src/shared/db/prisma.js';
import { hashPassword } from '../src/shared/security/password.js';
import { createAccessToken } from '../src/shared/security/tokens.js';

const authCookieFor = (user: { id: string; role: UserRole }): string => {
  return `accessToken=${createAccessToken(user)}`;
};

const createUser = async (role: UserRole) => {
  return prisma.user.create({
    data: {
      email: `${role.toLowerCase()}@example.com`,
      passwordHash: await hashPassword('password123'),
      role,
      status: UserStatus.ACTIVE
    }
  });
};

const createProduct = () => {
  return prisma.product.create({
    data: {
      name: 'Inventory Test Product',
      description: 'Product used by inventory integration tests',
      priceCents: 2500
    }
  });
};

const setInventory = (adminCookie: string, productId: string, availableQty: number) => {
  return request(app)
    .put(`/api/admin/inventory/${productId}`)
    .set('Cookie', adminCookie)
    .send({ availableQty });
};

describe('inventory integration', () => {
  beforeEach(async () => {
    await prisma.inventoryReservation.deleteMany();
    await prisma.inventoryItem.deleteMany();
    await prisma.product.deleteMany();
    await prisma.refreshSession.deleteMany();
    await prisma.user.deleteMany();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('admin can create inventory for a product', async () => {
    const admin = await createUser(UserRole.ADMIN);
    const product = await createProduct();

    const response = await setInventory(authCookieFor(admin), product.id, 12).expect(200);

    expect(response.body.inventory).toMatchObject({
      productId: product.id,
      availableQty: 12,
      reservedQty: 0
    });
  });

  it('admin can update availableQty without directly changing reservedQty', async () => {
    const admin = await createUser(UserRole.ADMIN);
    const product = await createProduct();
    const cookie = authCookieFor(admin);
    await setInventory(cookie, product.id, 12).expect(200);

    const response = await setInventory(cookie, product.id, 7).expect(200);

    expect(response.body.inventory).toMatchObject({ availableQty: 7, reservedQty: 0 });
  });

  it('customer cannot set inventory', async () => {
    const customer = await createUser(UserRole.CUSTOMER);
    const product = await createProduct();

    await setInventory(authCookieFor(customer), product.id, 12).expect(403);
    expect(await prisma.inventoryItem.count()).toBe(0);
  });

  it('unauthenticated user cannot set inventory', async () => {
    const product = await createProduct();

    await request(app)
      .put(`/api/admin/inventory/${product.id}`)
      .send({ availableQty: 12 })
      .expect(401);
    expect(await prisma.inventoryItem.count()).toBe(0);
  });

  it('public inventory route returns only productId and availableQty', async () => {
    const admin = await createUser(UserRole.ADMIN);
    const product = await createProduct();
    await setInventory(authCookieFor(admin), product.id, 12).expect(200);

    const response = await request(app).get(`/api/inventory/${product.id}`).expect(200);

    expect(response.body.inventory).toEqual({ productId: product.id, availableQty: 12 });
  });

  it('public inventory route hides inventory for an inactive product', async () => {
    const admin = await createUser(UserRole.ADMIN);
    const product = await createProduct();
    await setInventory(authCookieFor(admin), product.id, 12).expect(200);
    await prisma.product.update({
      where: { id: product.id },
      data: { status: ProductStatus.INACTIVE }
    });

    await request(app).get(`/api/inventory/${product.id}`).expect(404);
  });

  it('cannot create inventory for a missing product', async () => {
    const admin = await createUser(UserRole.ADMIN);

    const response = await setInventory(authCookieFor(admin), 'missing-product', 12).expect(404);

    expect(response.body.error.message).toBe('Product not found');
  });

  it('does not expose manual reservation mutation routes', async () => {
    const admin = await createUser(UserRole.ADMIN);
    const product = await createProduct();

    await request(app)
      .post('/api/admin/inventory/reservations')
      .set('Cookie', authCookieFor(admin))
      .send({ productId: product.id, quantity: 1, expiresInMinutes: 15 })
      .expect(404);
  });
});
