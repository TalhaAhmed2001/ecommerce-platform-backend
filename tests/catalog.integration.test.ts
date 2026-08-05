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

const productInput = {
  name: 'Trail Backpack',
  description: 'Durable everyday backpack',
  priceCents: 12999
};

describe('catalog integration', () => {
  beforeEach(async () => {
    await prisma.product.deleteMany();
    await prisma.refreshSession.deleteMany();
    await prisma.user.deleteMany();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('public product list only returns ACTIVE products', async () => {
    await prisma.product.createMany({
      data: [
        { ...productInput, name: 'Active Product', status: ProductStatus.ACTIVE },
        { ...productInput, name: 'Inactive Product', status: ProductStatus.INACTIVE }
      ]
    });

    const response = await request(app).get('/api/products').expect(200);

    expect(response.body.products).toHaveLength(1);
    expect(response.body.products[0]).toMatchObject({
      name: 'Active Product',
      status: ProductStatus.ACTIVE
    });
  });

  it('public product list supports optional search by name', async () => {
    await prisma.product.createMany({
      data: [
        { ...productInput, name: 'Trail Backpack', status: ProductStatus.ACTIVE },
        { ...productInput, name: 'Desk Lamp', status: ProductStatus.ACTIVE }
      ]
    });

    const response = await request(app).get('/api/products?search=trail').expect(200);

    expect(response.body.products).toHaveLength(1);
    expect(response.body.products[0].name).toBe('Trail Backpack');
  });

  it('public product detail returns ACTIVE product', async () => {
    const product = await prisma.product.create({
      data: { ...productInput, status: ProductStatus.ACTIVE }
    });

    const response = await request(app).get(`/api/products/${product.id}`).expect(200);

    expect(response.body.product).toMatchObject({
      id: product.id,
      name: productInput.name,
      status: ProductStatus.ACTIVE
    });
  });

  it('inactive product is hidden publicly', async () => {
    const product = await prisma.product.create({
      data: { ...productInput, status: ProductStatus.INACTIVE }
    });

    const response = await request(app).get(`/api/products/${product.id}`).expect(404);

    expect(response.body.error.message).toBe('Product not found');
  });

  it('admin can create product', async () => {
    const admin = await createUser(UserRole.ADMIN);

    const response = await request(app)
      .post('/api/admin/products')
      .set('Cookie', authCookieFor(admin))
      .send(productInput)
      .expect(201);

    expect(response.body.product).toMatchObject({
      name: productInput.name,
      description: productInput.description,
      priceCents: productInput.priceCents,
      status: ProductStatus.ACTIVE
    });
  });

  it('admin can list active and inactive products', async () => {
    const admin = await createUser(UserRole.ADMIN);
    await prisma.product.createMany({
      data: [
        { ...productInput, name: 'Active Product', status: ProductStatus.ACTIVE },
        { ...productInput, name: 'Inactive Product', status: ProductStatus.INACTIVE }
      ]
    });

    const response = await request(app)
      .get('/api/admin/products')
      .set('Cookie', authCookieFor(admin))
      .expect(200);

    expect(response.body.products).toHaveLength(2);
    expect(response.body.products.map((product: { status: ProductStatus }) => product.status)).toEqual(
      expect.arrayContaining([ProductStatus.ACTIVE, ProductStatus.INACTIVE])
    );
  });

  it('admin can update product', async () => {
    const admin = await createUser(UserRole.ADMIN);
    const product = await prisma.product.create({
      data: { ...productInput, status: ProductStatus.ACTIVE }
    });

    const response = await request(app)
      .patch(`/api/admin/products/${product.id}`)
      .set('Cookie', authCookieFor(admin))
      .send({
        name: 'Updated Backpack',
        priceCents: 15999,
        status: ProductStatus.INACTIVE
      })
      .expect(200);

    expect(response.body.product).toMatchObject({
      id: product.id,
      name: 'Updated Backpack',
      priceCents: 15999,
      status: ProductStatus.INACTIVE
    });
  });

  it('customer cannot create product', async () => {
    const customer = await createUser(UserRole.CUSTOMER);

    const response = await request(app)
      .post('/api/admin/products')
      .set('Cookie', authCookieFor(customer))
      .send(productInput)
      .expect(403);

    expect(response.body.error.message).toBe('Forbidden');
  });

  it('promoted customer token cannot create product', async () => {
    const customer = await createUser(UserRole.CUSTOMER);
    const cookie = authCookieFor(customer);
    await prisma.user.update({
      where: { id: customer.id },
      data: { role: UserRole.ADMIN }
    });

    const response = await request(app)
      .post('/api/admin/products')
      .set('Cookie', cookie)
      .send(productInput)
      .expect(403);

    expect(response.body.error.message).toBe('Forbidden');
  });

  it('downgraded admin token cannot create product', async () => {
    const admin = await createUser(UserRole.ADMIN);
    const cookie = authCookieFor(admin);
    await prisma.user.update({
      where: { id: admin.id },
      data: { role: UserRole.CUSTOMER }
    });

    const response = await request(app)
      .post('/api/admin/products')
      .set('Cookie', cookie)
      .send(productInput)
      .expect(403);

    expect(response.body.error.message).toBe('Forbidden');
  });

  it('disabled admin token cannot create product', async () => {
    const admin = await createUser(UserRole.ADMIN);
    const cookie = authCookieFor(admin);
    await prisma.user.update({
      where: { id: admin.id },
      data: { status: UserStatus.DISABLED }
    });

    const response = await request(app)
      .post('/api/admin/products')
      .set('Cookie', cookie)
      .send(productInput)
      .expect(403);

    expect(response.body.error.message).toBe('User account is disabled');
  });

  it('unauthenticated user cannot create product', async () => {
    const response = await request(app).post('/api/admin/products').send(productInput).expect(401);

    expect(response.body.error.message).toBe('Authentication required');
  });

  it('duplicate names are allowed', async () => {
    const admin = await createUser(UserRole.ADMIN);
    await request(app)
      .post('/api/admin/products')
      .set('Cookie', authCookieFor(admin))
      .send(productInput)
      .expect(201);

    await request(app)
      .post('/api/admin/products')
      .set('Cookie', authCookieFor(admin))
      .send(productInput)
      .expect(201);

    const count = await prisma.product.count({ where: { name: productInput.name } });
    expect(count).toBe(2);
  });
});
