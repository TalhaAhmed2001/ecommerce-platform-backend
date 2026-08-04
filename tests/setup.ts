/// <reference types="node" />

import dotenv from 'dotenv';

dotenv.config({ path: '.env.test' });

process.env.NODE_ENV ??= 'test';
process.env.PORT ??= '3001';
process.env.DATABASE_URL ??= 'postgresql://postgres:postgres@localhost:5432/ecomm_test';
process.env.ACCESS_TOKEN_SECRET ??= 'test-access-token-secret';
process.env.REFRESH_TOKEN_SECRET ??= 'test-refresh-token-secret';
process.env.ACCESS_TOKEN_EXPIRES_IN ??= '15m';
process.env.REFRESH_TOKEN_EXPIRES_IN ??= '7d';
process.env.COOKIE_SECURE ??= 'false';
process.env.COOKIE_SAME_SITE ??= 'lax';
process.env.FRONTEND_ORIGIN ??= 'http://localhost:5173';
