import { ProductStatus, ReservationStatus, UserRole, UserStatus } from '@prisma/client';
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

const reserve = (
  adminCookie: string,
  productId: string,
  quantity: number,
  expiresInMinutes = 15
) => {
  return request(app)
    .post('/api/admin/inventory/reservations')
    .set('Cookie', adminCookie)
    .send({ productId, quantity, expiresInMinutes });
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

  it('reserve decreases availableQty and increases reservedQty', async () => {
    const admin = await createUser(UserRole.ADMIN);
    const product = await createProduct();
    const cookie = authCookieFor(admin);
    await setInventory(cookie, product.id, 10).expect(200);

    const response = await reserve(cookie, product.id, 3).expect(201);
    const inventory = await prisma.inventoryItem.findUniqueOrThrow({ where: { productId: product.id } });

    expect(response.body.reservation).toMatchObject({ quantity: 3, status: ReservationStatus.ACTIVE });
    expect(inventory).toMatchObject({ availableQty: 7, reservedQty: 3 });
  });

  it('cannot reserve more than availableQty', async () => {
    const admin = await createUser(UserRole.ADMIN);
    const product = await createProduct();
    const cookie = authCookieFor(admin);
    await setInventory(cookie, product.id, 2).expect(200);

    await reserve(cookie, product.id, 3).expect(409);
    const inventory = await prisma.inventoryItem.findUniqueOrThrow({ where: { productId: product.id } });

    expect(inventory).toMatchObject({ availableQty: 2, reservedQty: 0 });
    expect(await prisma.inventoryReservation.count()).toBe(0);
  });

  it('reclaims expired reservations before checking availableQty', async () => {
    const admin = await createUser(UserRole.ADMIN);
    const product = await createProduct();
    const cookie = authCookieFor(admin);
    await setInventory(cookie, product.id, 10).expect(200);
    const expiredReservation = (await reserve(cookie, product.id, 8).expect(201)).body.reservation;
    await prisma.inventoryReservation.update({
      where: { id: expiredReservation.id },
      data: { expiresAt: new Date(Date.now() - 60_000) }
    });

    const response = await reserve(cookie, product.id, 5).expect(201);
    const inventory = await prisma.inventoryItem.findUniqueOrThrow({ where: { productId: product.id } });
    const reclaimedReservation = await prisma.inventoryReservation.findUniqueOrThrow({
      where: { id: expiredReservation.id }
    });

    expect(response.body.reservation).toMatchObject({
      quantity: 5,
      status: ReservationStatus.ACTIVE
    });
    expect(reclaimedReservation.status).toBe(ReservationStatus.EXPIRED);
    expect(inventory).toMatchObject({ availableQty: 5, reservedQty: 5 });
  });

  it('persists expired reservation reclamation when new stock is still insufficient', async () => {
    const admin = await createUser(UserRole.ADMIN);
    const product = await createProduct();
    const cookie = authCookieFor(admin);
    await setInventory(cookie, product.id, 10).expect(200);
    const expiredReservation = (await reserve(cookie, product.id, 8).expect(201)).body.reservation;
    await prisma.inventoryReservation.update({
      where: { id: expiredReservation.id },
      data: { expiresAt: new Date(Date.now() - 60_000) }
    });

    await reserve(cookie, product.id, 11).expect(409);
    const inventory = await prisma.inventoryItem.findUniqueOrThrow({ where: { productId: product.id } });
    const reclaimedReservation = await prisma.inventoryReservation.findUniqueOrThrow({
      where: { id: expiredReservation.id }
    });

    expect(reclaimedReservation.status).toBe(ReservationStatus.EXPIRED);
    expect(inventory).toMatchObject({ availableQty: 10, reservedQty: 0 });
  });

  it('release restores availableQty and decreases reservedQty', async () => {
    const admin = await createUser(UserRole.ADMIN);
    const product = await createProduct();
    const cookie = authCookieFor(admin);
    await setInventory(cookie, product.id, 10).expect(200);
    const reservation = (await reserve(cookie, product.id, 3).expect(201)).body.reservation;

    await request(app)
      .post(`/api/admin/inventory/reservations/${reservation.id}/release`)
      .set('Cookie', cookie)
      .expect(200);
    const inventory = await prisma.inventoryItem.findUniqueOrThrow({ where: { productId: product.id } });

    expect(inventory).toMatchObject({ availableQty: 10, reservedQty: 0 });
  });

  it('commit decreases reservedQty without increasing availableQty', async () => {
    const admin = await createUser(UserRole.ADMIN);
    const product = await createProduct();
    const cookie = authCookieFor(admin);
    await setInventory(cookie, product.id, 10).expect(200);
    const reservation = (await reserve(cookie, product.id, 3).expect(201)).body.reservation;

    await request(app)
      .post(`/api/admin/inventory/reservations/${reservation.id}/commit`)
      .set('Cookie', cookie)
      .expect(200);
    const inventory = await prisma.inventoryItem.findUniqueOrThrow({ where: { productId: product.id } });

    expect(inventory).toMatchObject({ availableQty: 7, reservedQty: 0 });
  });

  it('duplicate release returns 409 and does not change stock twice', async () => {
    const admin = await createUser(UserRole.ADMIN);
    const product = await createProduct();
    const cookie = authCookieFor(admin);
    await setInventory(cookie, product.id, 10).expect(200);
    const reservation = (await reserve(cookie, product.id, 3).expect(201)).body.reservation;
    const route = `/api/admin/inventory/reservations/${reservation.id}/release`;

    await request(app).post(route).set('Cookie', cookie).expect(200);
    await request(app).post(route).set('Cookie', cookie).expect(409);
    const inventory = await prisma.inventoryItem.findUniqueOrThrow({ where: { productId: product.id } });

    expect(inventory).toMatchObject({ availableQty: 10, reservedQty: 0 });
  });

  it('duplicate commit returns 409 and does not change stock twice', async () => {
    const admin = await createUser(UserRole.ADMIN);
    const product = await createProduct();
    const cookie = authCookieFor(admin);
    await setInventory(cookie, product.id, 10).expect(200);
    const reservation = (await reserve(cookie, product.id, 3).expect(201)).body.reservation;
    const route = `/api/admin/inventory/reservations/${reservation.id}/commit`;

    await request(app).post(route).set('Cookie', cookie).expect(200);
    await request(app).post(route).set('Cookie', cookie).expect(409);
    const inventory = await prisma.inventoryItem.findUniqueOrThrow({ where: { productId: product.id } });

    expect(inventory).toMatchObject({ availableQty: 7, reservedQty: 0 });
  });

  it('cannot commit an expired ACTIVE reservation', async () => {
    const admin = await createUser(UserRole.ADMIN);
    const product = await createProduct();
    const cookie = authCookieFor(admin);
    await setInventory(cookie, product.id, 10).expect(200);
    const reservation = (await reserve(cookie, product.id, 3).expect(201)).body.reservation;
    await prisma.inventoryReservation.update({
      where: { id: reservation.id },
      data: { expiresAt: new Date(Date.now() - 60_000) }
    });

    const response = await request(app)
      .post(`/api/admin/inventory/reservations/${reservation.id}/commit`)
      .set('Cookie', cookie)
      .expect(409);
    const inventory = await prisma.inventoryItem.findUniqueOrThrow({ where: { productId: product.id } });
    const unchangedReservation = await prisma.inventoryReservation.findUniqueOrThrow({
      where: { id: reservation.id }
    });

    expect(response.body.error.message).toBe('Reservation has expired');
    expect(unchangedReservation.status).toBe(ReservationStatus.ACTIVE);
    expect(inventory).toMatchObject({ availableQty: 7, reservedQty: 3 });
  });

  it('expired ACTIVE reservation can be expired and stock restored', async () => {
    const admin = await createUser(UserRole.ADMIN);
    const product = await createProduct();
    const cookie = authCookieFor(admin);
    await setInventory(cookie, product.id, 10).expect(200);
    const reservation = (await reserve(cookie, product.id, 3).expect(201)).body.reservation;
    await prisma.inventoryReservation.update({
      where: { id: reservation.id },
      data: { expiresAt: new Date(Date.now() - 60_000) }
    });

    const response = await request(app)
      .post(`/api/admin/inventory/reservations/${reservation.id}/expire`)
      .set('Cookie', cookie)
      .expect(200);
    const inventory = await prisma.inventoryItem.findUniqueOrThrow({ where: { productId: product.id } });

    expect(response.body.reservation.status).toBe(ReservationStatus.EXPIRED);
    expect(inventory).toMatchObject({ availableQty: 10, reservedQty: 0 });
  });

  it('cannot expire reservation before expiresAt', async () => {
    const admin = await createUser(UserRole.ADMIN);
    const product = await createProduct();
    const cookie = authCookieFor(admin);
    await setInventory(cookie, product.id, 10).expect(200);
    const reservation = (await reserve(cookie, product.id, 3).expect(201)).body.reservation;

    await request(app)
      .post(`/api/admin/inventory/reservations/${reservation.id}/expire`)
      .set('Cookie', cookie)
      .expect(409);
    const inventory = await prisma.inventoryItem.findUniqueOrThrow({ where: { productId: product.id } });
    const unchangedReservation = await prisma.inventoryReservation.findUniqueOrThrow({
      where: { id: reservation.id }
    });

    expect(unchangedReservation.status).toBe(ReservationStatus.ACTIVE);
    expect(inventory).toMatchObject({ availableQty: 7, reservedQty: 3 });
  });
});
