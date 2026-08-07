import {
  OrderStatus,
  PaymentProvider,
  PaymentStatus,
  ProductStatus,
  ReservationStatus,
  UserRole,
  UserStatus
} from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { app } from '../src/app.js';
import { commitReservationsInTransaction } from '../src/modules/inventory/inventory.service.js';
import { prisma } from '../src/shared/db/prisma.js';
import { hashPassword } from '../src/shared/security/password.js';
import { createAccessToken } from '../src/shared/security/tokens.js';

const authCookieFor = (user: { id: string; role: UserRole }): string => {
  return `accessToken=${createAccessToken(user)}`;
};

const createUser = async (email: string, role = UserRole.CUSTOMER) => {
  return prisma.user.create({
    data: {
      email,
      passwordHash: await hashPassword('password123'),
      role,
      status: UserStatus.ACTIVE
    }
  });
};

const createProduct = async (
  name: string,
  availableQty?: number,
  status = ProductStatus.ACTIVE,
  priceCents = 2500
) => {
  return prisma.product.create({
    data: {
      name,
      priceCents,
      status,
      ...(availableQty === undefined
        ? {}
        : { inventoryItem: { create: { availableQty } } })
    }
  });
};

const checkout = (
  cookie: string,
  items: Array<{ productId: string; quantity: number }>
) => request(app).post('/api/orders/checkout').set('Cookie', cookie).send({ items });

const paymentCallback = (
  cookie: string,
  paymentId: string,
  result: 'succeed' | 'fail'
) => request(app).post(`/api/payments/${paymentId}/${result}`).set('Cookie', cookie);

describe('orders and payments integration', () => {
  beforeEach(async () => {
    await prisma.order.deleteMany();
    await prisma.inventoryReservation.deleteMany();
    await prisma.inventoryItem.deleteMany();
    await prisma.product.deleteMany();
    await prisma.refreshSession.deleteMany();
    await prisma.user.deleteMany();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('unauthenticated user cannot checkout', async () => {
    const product = await createProduct('Backpack', 5);

    await request(app)
      .post('/api/orders/checkout')
      .send({ items: [{ productId: product.id, quantity: 1 }] })
      .expect(401);

    expect(await prisma.order.count()).toBe(0);
  });

  it('disabled user cannot checkout with an existing access token', async () => {
    const user = await createUser('customer@example.com');
    const cookie = authCookieFor(user);
    const product = await createProduct('Backpack', 5);
    await prisma.user.update({
      where: { id: user.id },
      data: { status: UserStatus.DISABLED }
    });

    const response = await checkout(cookie, [
      { productId: product.id, quantity: 1 }
    ]).expect(403);

    expect(response.body.error.message).toBe('User account is disabled');
    expect(await prisma.order.count()).toBe(0);
  });

  it('checkout rejects empty items', async () => {
    const user = await createUser('customer@example.com');

    await checkout(authCookieFor(user), []).expect(400);
    expect(await prisma.order.count()).toBe(0);
  });

  it('checkout rejects duplicate productId', async () => {
    const user = await createUser('customer@example.com');
    const product = await createProduct('Backpack', 5);

    await checkout(authCookieFor(user), [
      { productId: product.id, quantity: 1 },
      { productId: product.id, quantity: 2 }
    ]).expect(400);

    expect(await prisma.inventoryReservation.count()).toBe(0);
  });

  it('checkout rejects inactive product', async () => {
    const user = await createUser('customer@example.com');
    const product = await createProduct('Inactive Backpack', 5, ProductStatus.INACTIVE);

    const response = await checkout(authCookieFor(user), [
      { productId: product.id, quantity: 1 }
    ]).expect(409);

    expect(response.body.error.message).toBe('Product is not active');
  });

  it('checkout rejects product with no inventory', async () => {
    const user = await createUser('customer@example.com');
    const product = await createProduct('Backpack');

    const response = await checkout(authCookieFor(user), [
      { productId: product.id, quantity: 1 }
    ]).expect(404);

    expect(response.body.error.message).toBe('Inventory not found');
  });

  it('checkout rejects quantity greater than availableQty', async () => {
    const user = await createUser('customer@example.com');
    const product = await createProduct('Backpack', 2);

    await checkout(authCookieFor(user), [{ productId: product.id, quantity: 3 }]).expect(409);

    const inventory = await prisma.inventoryItem.findUniqueOrThrow({
      where: { productId: product.id }
    });
    expect(inventory).toMatchObject({ availableQty: 2, reservedQty: 0 });
  });

  it('successful checkout creates snapshots, payment, and active reservations', async () => {
    const user = await createUser('customer@example.com');
    const product = await createProduct('Trail Backpack', 5, ProductStatus.ACTIVE, 12999);

    const response = await checkout(authCookieFor(user), [
      { productId: product.id, quantity: 2 }
    ]).expect(201);

    expect(response.body.order).toMatchObject({
      userId: user.id,
      status: OrderStatus.PAYMENT_PENDING,
      subtotalCents: 25998,
      totalCents: 25998,
      items: [
        {
          productId: product.id,
          productName: 'Trail Backpack',
          unitPriceCents: 12999,
          quantity: 2,
          lineTotalCents: 25998
        }
      ],
      payment: {
        status: PaymentStatus.PENDING,
        amountCents: 25998,
        provider: PaymentProvider.FAKE
      }
    });
    expect(response.body.payment.id).toBe(response.body.order.payment.id);

    const order = await prisma.order.findUniqueOrThrow({
      where: { id: response.body.order.id },
      include: { items: true, payment: true }
    });
    const reservation = await prisma.inventoryReservation.findUniqueOrThrow({
      where: { id: order.items[0].reservationId! }
    });
    expect(order.payment?.status).toBe(PaymentStatus.PENDING);
    expect(reservation).toMatchObject({ quantity: 2, status: ReservationStatus.ACTIVE });
  });

  it('successful checkout decreases availableQty and increases reservedQty', async () => {
    const user = await createUser('customer@example.com');
    const product = await createProduct('Backpack', 10);

    await checkout(authCookieFor(user), [{ productId: product.id, quantity: 3 }]).expect(201);

    const inventory = await prisma.inventoryItem.findUniqueOrThrow({
      where: { productId: product.id }
    });
    expect(inventory).toMatchObject({ availableQty: 7, reservedQty: 3 });
  });

  it('checkout reserves items in a stable productId order', async () => {
    const user = await createUser('customer@example.com');
    const firstProduct = await createProduct('First Product', 5);
    const secondProduct = await createProduct('Second Product', 5);
    const products = [firstProduct, secondProduct].sort((first, second) =>
      first.id < second.id ? -1 : first.id > second.id ? 1 : 0
    );

    const response = await checkout(authCookieFor(user), [
      { productId: products[1].id, quantity: 1 },
      { productId: products[0].id, quantity: 1 }
    ]).expect(201);

    expect(response.body.order.items.map((item: { productId: string }) => item.productId)).toEqual(
      products.map((product) => product.id)
    );
  });

  it('checkout failure with multiple items does not leave partial reservations', async () => {
    const user = await createUser('customer@example.com');
    const availableProduct = await createProduct('Available Product', 10);
    const unavailableProduct = await createProduct('Unavailable Product', 1);

    await checkout(authCookieFor(user), [
      { productId: availableProduct.id, quantity: 3 },
      { productId: unavailableProduct.id, quantity: 2 }
    ]).expect(409);

    const inventories = await prisma.inventoryItem.findMany({ orderBy: { productId: 'asc' } });
    expect(inventories).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ productId: availableProduct.id, availableQty: 10, reservedQty: 0 }),
        expect.objectContaining({ productId: unavailableProduct.id, availableQty: 1, reservedQty: 0 })
      ])
    );
    expect(await prisma.inventoryReservation.count()).toBe(0);
    expect(await prisma.order.count()).toBe(0);
  });

  it('user can list only their own orders', async () => {
    const firstUser = await createUser('first@example.com');
    const secondUser = await createUser('second@example.com');
    const firstProduct = await createProduct('First Product', 5);
    const secondProduct = await createProduct('Second Product', 5);
    await checkout(authCookieFor(firstUser), [
      { productId: firstProduct.id, quantity: 1 }
    ]).expect(201);
    await checkout(authCookieFor(secondUser), [
      { productId: secondProduct.id, quantity: 1 }
    ]).expect(201);

    const response = await request(app)
      .get('/api/orders/my')
      .set('Cookie', authCookieFor(firstUser))
      .expect(200);

    expect(response.body.orders).toHaveLength(1);
    expect(response.body.orders[0].userId).toBe(firstUser.id);
  });

  it('user cannot view another user order', async () => {
    const owner = await createUser('owner@example.com');
    const otherUser = await createUser('other@example.com');
    const product = await createProduct('Backpack', 5);
    const created = await checkout(authCookieFor(owner), [
      { productId: product.id, quantity: 1 }
    ]).expect(201);

    await request(app)
      .get(`/api/orders/${created.body.order.id}`)
      .set('Cookie', authCookieFor(otherUser))
      .expect(403);
  });

  it('stale admin role cannot view or pay another user order', async () => {
    const owner = await createUser('owner@example.com');
    const admin = await createUser('admin@example.com', UserRole.ADMIN);
    const staleAdminCookie = authCookieFor(admin);
    const product = await createProduct('Backpack', 5);
    const created = await checkout(authCookieFor(owner), [
      { productId: product.id, quantity: 1 }
    ]).expect(201);
    await prisma.user.update({
      where: { id: admin.id },
      data: { role: UserRole.CUSTOMER }
    });

    const orderResponse = await request(app)
      .get(`/api/orders/${created.body.order.id}`)
      .set('Cookie', staleAdminCookie)
      .expect(401);
    const paymentResponse = await paymentCallback(
      staleAdminCookie,
      created.body.payment.id,
      'succeed'
    ).expect(401);

    expect(orderResponse.body.error.message).toBe(
      'Session permissions changed. Please log in again.'
    );
    expect(paymentResponse.body.error.message).toBe(
      'Session permissions changed. Please log in again.'
    );
    const payment = await prisma.payment.findUniqueOrThrow({
      where: { id: created.body.payment.id }
    });
    expect(payment.status).toBe(PaymentStatus.PENDING);
  });

  it('order listing lazily expires elapsed reservations and restores inventory', async () => {
    const user = await createUser('customer@example.com');
    const cookie = authCookieFor(user);
    const product = await createProduct('Backpack', 10);
    const created = await checkout(cookie, [
      { productId: product.id, quantity: 3 }
    ]).expect(201);
    await prisma.inventoryReservation.update({
      where: { id: created.body.order.items[0].reservationId },
      data: { expiresAt: new Date(Date.now() - 60_000) }
    });

    const response = await request(app).get('/api/orders/my').set('Cookie', cookie).expect(200);

    const inventory = await prisma.inventoryItem.findUniqueOrThrow({
      where: { productId: product.id }
    });
    const reservation = await prisma.inventoryReservation.findUniqueOrThrow({
      where: { id: created.body.order.items[0].reservationId }
    });
    expect(response.body.orders[0].status).toBe(OrderStatus.EXPIRED);
    expect(response.body.orders[0].payment.status).toBe(PaymentStatus.FAILED);
    expect(reservation.status).toBe(ReservationStatus.EXPIRED);
    expect(inventory).toMatchObject({ availableQty: 10, reservedQty: 0 });
  });

  it('payment success confirms order and commits inventory', async () => {
    const user = await createUser('customer@example.com');
    const product = await createProduct('Backpack', 10);
    const created = await checkout(authCookieFor(user), [
      { productId: product.id, quantity: 3 }
    ]).expect(201);

    const response = await paymentCallback(
      authCookieFor(user),
      created.body.payment.id,
      'succeed'
    ).expect(200);

    const inventory = await prisma.inventoryItem.findUniqueOrThrow({
      where: { productId: product.id }
    });
    const reservation = await prisma.inventoryReservation.findUniqueOrThrow({
      where: { id: created.body.order.items[0].reservationId }
    });
    expect(response.body.payment.status).toBe(PaymentStatus.SUCCEEDED);
    expect(response.body.order.status).toBe(OrderStatus.CONFIRMED);
    expect(reservation.status).toBe(ReservationStatus.COMMITTED);
    expect(inventory).toMatchObject({ availableQty: 7, reservedQty: 0 });
  });

  it('reservation commit uses the payment evaluation time at the expiry boundary', async () => {
    const user = await createUser('customer@example.com');
    const product = await createProduct('Backpack', 10);
    const created = await checkout(authCookieFor(user), [
      { productId: product.id, quantity: 3 }
    ]).expect(201);
    const reservationId = created.body.order.items[0].reservationId as string;
    const expiresAt = new Date(Date.now() - 1_000);
    const evaluatedAt = new Date(expiresAt.getTime() - 1);
    await prisma.inventoryReservation.update({
      where: { id: reservationId },
      data: { expiresAt }
    });

    await prisma.$transaction((client) =>
      commitReservationsInTransaction(client, [reservationId], evaluatedAt)
    );

    const reservation = await prisma.inventoryReservation.findUniqueOrThrow({
      where: { id: reservationId }
    });
    const inventory = await prisma.inventoryItem.findUniqueOrThrow({
      where: { productId: product.id }
    });
    expect(reservation.status).toBe(ReservationStatus.COMMITTED);
    expect(inventory).toMatchObject({ availableQty: 7, reservedQty: 0 });
  });

  it('payment failure fails order and releases inventory', async () => {
    const user = await createUser('customer@example.com');
    const product = await createProduct('Backpack', 10);
    const created = await checkout(authCookieFor(user), [
      { productId: product.id, quantity: 3 }
    ]).expect(201);

    const response = await paymentCallback(
      authCookieFor(user),
      created.body.payment.id,
      'fail'
    ).expect(200);

    const inventory = await prisma.inventoryItem.findUniqueOrThrow({
      where: { productId: product.id }
    });
    const reservation = await prisma.inventoryReservation.findUniqueOrThrow({
      where: { id: created.body.order.items[0].reservationId }
    });
    expect(response.body.payment.status).toBe(PaymentStatus.FAILED);
    expect(response.body.order.status).toBe(OrderStatus.FAILED);
    expect(reservation.status).toBe(ReservationStatus.RELEASED);
    expect(inventory).toMatchObject({ availableQty: 10, reservedQty: 0 });
  });

  it('disabled user cannot transition payment with an existing access token', async () => {
    const user = await createUser('customer@example.com');
    const cookie = authCookieFor(user);
    const product = await createProduct('Backpack', 10);
    const created = await checkout(cookie, [
      { productId: product.id, quantity: 3 }
    ]).expect(201);
    await prisma.user.update({
      where: { id: user.id },
      data: { status: UserStatus.DISABLED }
    });

    const response = await paymentCallback(cookie, created.body.payment.id, 'succeed').expect(403);

    expect(response.body.error.message).toBe('User account is disabled');
    const inventory = await prisma.inventoryItem.findUniqueOrThrow({
      where: { productId: product.id }
    });
    const payment = await prisma.payment.findUniqueOrThrow({
      where: { id: created.body.payment.id }
    });
    expect(payment.status).toBe(PaymentStatus.PENDING);
    expect(inventory).toMatchObject({ availableQty: 7, reservedQty: 3 });
  });

  it('payment success after reservation expiry expires the order and returns 409', async () => {
    const user = await createUser('customer@example.com');
    const cookie = authCookieFor(user);
    const product = await createProduct('Backpack', 10);
    const created = await checkout(cookie, [
      { productId: product.id, quantity: 3 }
    ]).expect(201);
    await prisma.inventoryReservation.update({
      where: { id: created.body.order.items[0].reservationId },
      data: { expiresAt: new Date(Date.now() - 60_000) }
    });

    const response = await paymentCallback(cookie, created.body.payment.id, 'succeed').expect(409);

    const order = await prisma.order.findUniqueOrThrow({ where: { id: created.body.order.id } });
    const payment = await prisma.payment.findUniqueOrThrow({
      where: { id: created.body.payment.id }
    });
    const inventory = await prisma.inventoryItem.findUniqueOrThrow({
      where: { productId: product.id }
    });
    expect(response.body.error.message).toBe('Payment reservation has expired');
    expect(order.status).toBe(OrderStatus.EXPIRED);
    expect(payment.status).toBe(PaymentStatus.FAILED);
    expect(inventory).toMatchObject({ availableQty: 10, reservedQty: 0 });
  });

  it('payment failure after reservation expiry idempotently returns the expired order', async () => {
    const user = await createUser('customer@example.com');
    const cookie = authCookieFor(user);
    const product = await createProduct('Backpack', 10);
    const created = await checkout(cookie, [
      { productId: product.id, quantity: 3 }
    ]).expect(201);
    await prisma.inventoryReservation.update({
      where: { id: created.body.order.items[0].reservationId },
      data: { expiresAt: new Date(Date.now() - 60_000) }
    });

    const firstResponse = await paymentCallback(cookie, created.body.payment.id, 'fail').expect(200);
    const secondResponse = await paymentCallback(cookie, created.body.payment.id, 'fail').expect(200);

    expect(firstResponse.body.order.status).toBe(OrderStatus.EXPIRED);
    expect(firstResponse.body.payment.status).toBe(PaymentStatus.FAILED);
    expect(secondResponse.body.order.status).toBe(OrderStatus.EXPIRED);
    const inventory = await prisma.inventoryItem.findUniqueOrThrow({
      where: { productId: product.id }
    });
    expect(inventory).toMatchObject({ availableQty: 10, reservedQty: 0 });
  });

  it('payment expiry recognizes reservations already reclaimed by another checkout', async () => {
    const owner = await createUser('owner@example.com');
    const secondUser = await createUser('second@example.com');
    const ownerCookie = authCookieFor(owner);
    const product = await createProduct('Backpack', 10);
    const created = await checkout(ownerCookie, [
      { productId: product.id, quantity: 3 }
    ]).expect(201);
    await prisma.inventoryReservation.update({
      where: { id: created.body.order.items[0].reservationId },
      data: { expiresAt: new Date(Date.now() - 60_000) }
    });
    await checkout(authCookieFor(secondUser), [
      { productId: product.id, quantity: 2 }
    ]).expect(201);

    await paymentCallback(ownerCookie, created.body.payment.id, 'succeed').expect(409);

    const inventory = await prisma.inventoryItem.findUniqueOrThrow({
      where: { productId: product.id }
    });
    const order = await prisma.order.findUniqueOrThrow({ where: { id: created.body.order.id } });
    const payment = await prisma.payment.findUniqueOrThrow({
      where: { id: created.body.payment.id }
    });
    expect(order.status).toBe(OrderStatus.EXPIRED);
    expect(payment.status).toBe(PaymentStatus.FAILED);
    expect(inventory).toMatchObject({ availableQty: 8, reservedQty: 2 });
  });

  it('duplicate payment success does not double-commit inventory', async () => {
    const user = await createUser('customer@example.com');
    const product = await createProduct('Backpack', 10);
    const created = await checkout(authCookieFor(user), [
      { productId: product.id, quantity: 3 }
    ]).expect(201);
    const callback = () => paymentCallback(authCookieFor(user), created.body.payment.id, 'succeed');

    await callback().expect(200);
    await callback().expect(200);

    const inventory = await prisma.inventoryItem.findUniqueOrThrow({
      where: { productId: product.id }
    });
    expect(inventory).toMatchObject({ availableQty: 7, reservedQty: 0 });
  });

  it('duplicate payment failure does not double-release inventory', async () => {
    const user = await createUser('customer@example.com');
    const product = await createProduct('Backpack', 10);
    const created = await checkout(authCookieFor(user), [
      { productId: product.id, quantity: 3 }
    ]).expect(201);
    const callback = () => paymentCallback(authCookieFor(user), created.body.payment.id, 'fail');

    await callback().expect(200);
    await callback().expect(200);

    const inventory = await prisma.inventoryItem.findUniqueOrThrow({
      where: { productId: product.id }
    });
    expect(inventory).toMatchObject({ availableQty: 10, reservedQty: 0 });
  });

  it('payment failure after success is rejected and inventory remains committed', async () => {
    const user = await createUser('customer@example.com');
    const product = await createProduct('Backpack', 10);
    const created = await checkout(authCookieFor(user), [
      { productId: product.id, quantity: 3 }
    ]).expect(201);
    const cookie = authCookieFor(user);

    await paymentCallback(cookie, created.body.payment.id, 'succeed').expect(200);
    await paymentCallback(cookie, created.body.payment.id, 'fail').expect(409);

    const inventory = await prisma.inventoryItem.findUniqueOrThrow({
      where: { productId: product.id }
    });
    expect(inventory).toMatchObject({ availableQty: 7, reservedQty: 0 });
  });

  it('payment success after failure is rejected and inventory remains released', async () => {
    const user = await createUser('customer@example.com');
    const product = await createProduct('Backpack', 10);
    const created = await checkout(authCookieFor(user), [
      { productId: product.id, quantity: 3 }
    ]).expect(201);
    const cookie = authCookieFor(user);

    await paymentCallback(cookie, created.body.payment.id, 'fail').expect(200);
    await paymentCallback(cookie, created.body.payment.id, 'succeed').expect(409);

    const inventory = await prisma.inventoryItem.findUniqueOrThrow({
      where: { productId: product.id }
    });
    expect(inventory).toMatchObject({ availableQty: 10, reservedQty: 0 });
  });
});
