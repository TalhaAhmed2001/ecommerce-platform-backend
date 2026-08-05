import { UserRole } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { app } from '../src/app.js';
import { prisma } from '../src/shared/db/prisma.js';
import { verifyRefreshToken } from '../src/shared/security/tokens.js';

const credentials = {
  email: 'Customer@Example.com',
  password: 'password123'
};

const cookieHeader = (response: request.Response): string[] => {
  const header = response.headers['set-cookie'];
  return Array.isArray(header) ? header : [];
};

const cookieValue = (cookies: string[], name: string): string => {
  const cookie = cookies.find((value) => value.startsWith(`${name}=`));
  if (!cookie) {
    throw new Error(`Missing ${name} cookie`);
  }

  return cookie.split(';')[0];
};

describe('auth integration', () => {
  beforeEach(async () => {
    await prisma.refreshSession.deleteMany();
    await prisma.user.deleteMany();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('register creates a customer user and sets auth cookies', async () => {
    const response = await request(app).post('/api/auth/register').send(credentials).expect(201);

    expect(response.body.user).toMatchObject({
      email: 'customer@example.com',
      role: 'CUSTOMER',
      status: 'ACTIVE'
    });
    expect(response.body.user.passwordHash).toBeUndefined();
    expect(cookieValue(cookieHeader(response), 'accessToken')).toContain('accessToken=');
    expect(cookieValue(cookieHeader(response), 'refreshToken')).toContain('refreshToken=');
  });

  it('duplicate register returns 409', async () => {
    await request(app).post('/api/auth/register').send(credentials).expect(201);

    const response = await request(app).post('/api/auth/register').send(credentials).expect(409);

    expect(response.body.error.message).toBe('Email is already registered');
  });

  it('login works with valid credentials', async () => {
    await request(app).post('/api/auth/register').send(credentials).expect(201);

    const response = await request(app).post('/api/auth/login').send(credentials).expect(200);

    expect(response.body.user.email).toBe('customer@example.com');
    expect(cookieValue(cookieHeader(response), 'accessToken')).toContain('accessToken=');
    expect(cookieValue(cookieHeader(response), 'refreshToken')).toContain('refreshToken=');
  });

  it('login fails with wrong password', async () => {
    await request(app).post('/api/auth/register').send(credentials).expect(201);

    const response = await request(app)
      .post('/api/auth/login')
      .send({ ...credentials, password: 'wrongpassword' })
      .expect(401);

    expect(response.body.error.message).toBe('Invalid email or password');
  });

  it('/me works with an access token cookie', async () => {
    const registerResponse = await request(app).post('/api/auth/register').send(credentials).expect(201);
    const accessToken = cookieValue(cookieHeader(registerResponse), 'accessToken');

    const response = await request(app).get('/api/auth/me').set('Cookie', accessToken).expect(200);

    expect(response.body.user.email).toBe('customer@example.com');
  });

  it('/me rejects an access token whose role no longer matches the user', async () => {
    const registerResponse = await request(app).post('/api/auth/register').send(credentials).expect(201);
    const accessToken = cookieValue(cookieHeader(registerResponse), 'accessToken');
    await prisma.user.update({
      where: { email: 'customer@example.com' },
      data: { role: UserRole.ADMIN }
    });

    const response = await request(app)
      .get('/api/auth/me')
      .set('Cookie', accessToken)
      .expect(401);

    expect(response.body.error.message).toBe('Session permissions changed. Please log in again.');
  });

  it('/me fails without a token', async () => {
    const response = await request(app).get('/api/auth/me').expect(401);

    expect(response.body.error.message).toBe('Authentication required');
  });

  it('refresh rotates the refresh token', async () => {
    const registerResponse = await request(app).post('/api/auth/register').send(credentials).expect(201);
    const oldRefreshCookie = cookieValue(cookieHeader(registerResponse), 'refreshToken');
    const oldRefreshToken = oldRefreshCookie.replace('refreshToken=', '');

    const response = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', oldRefreshCookie)
      .expect(200);

    const newRefreshCookie = cookieValue(cookieHeader(response), 'refreshToken');
    expect(newRefreshCookie).not.toBe(oldRefreshCookie);

    const oldPayload = verifyRefreshToken(oldRefreshToken);
    const oldSession = await prisma.refreshSession.findUniqueOrThrow({
      where: { id: oldPayload.sessionId }
    });

    expect(oldSession.revokedAt).toBeInstanceOf(Date);
    expect(response.body.user.email).toBe('customer@example.com');
  });

  it('logout clears cookies and revokes the refresh session', async () => {
    const registerResponse = await request(app).post('/api/auth/register').send(credentials).expect(201);
    const refreshCookie = cookieValue(cookieHeader(registerResponse), 'refreshToken');
    const refreshToken = refreshCookie.replace('refreshToken=', '');
    const payload = verifyRefreshToken(refreshToken);

    const response = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', refreshCookie)
      .expect(200);

    expect(response.body).toEqual({ success: true });
    expect(cookieHeader(response).some((cookie) => cookie.startsWith('accessToken=;'))).toBe(true);
    expect(cookieHeader(response).some((cookie) => cookie.startsWith('refreshToken=;'))).toBe(true);

    const session = await prisma.refreshSession.findUniqueOrThrow({
      where: { id: payload.sessionId }
    });
    expect(session.revokedAt).toBeInstanceOf(Date);
  });
});
