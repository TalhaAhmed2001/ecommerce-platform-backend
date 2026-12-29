import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import dotenv from 'dotenv';

const testEnv = dotenv.parse(readFileSync('.env.test'));
const databaseUrl = new URL(testEnv.DATABASE_URL ?? '');

if (!['postgresql:', 'postgres:'].includes(databaseUrl.protocol) ||
    !['localhost', '127.0.0.1'].includes(databaseUrl.hostname) ||
    databaseUrl.pathname !== '/ecomm_test') {
  throw new Error('E2E requires a local ecomm_test database in backend/.env.test');
}

Object.assign(process.env, testEnv, {
  NODE_ENV: 'test',
  PORT: '4001',
  FRONTEND_ORIGIN: 'http://localhost:5174',
  COOKIE_SECURE: 'false',
  COOKIE_SAME_SITE: 'lax',
  DATABASE_URL: testEnv.DATABASE_URL
});

execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], {
  stdio: 'inherit'
});

const { prisma } = await import('../src/shared/db/prisma.js');
const { hashPassword } = await import('../src/shared/security/password.js');
const passwordHash = await hashPassword('e2e-password123');
await prisma.user.upsert({
  where: { email: 'playwright-admin@example.test' },
  create: { email: 'playwright-admin@example.test', passwordHash, role: 'ADMIN' },
  update: { passwordHash, role: 'ADMIN', status: 'ACTIVE' }
});

const { app } = await import('../src/app.js');
const server = app.listen(4001, 'localhost');

const shutdown = () => {
  server.close(() => {
    void prisma.$disconnect();
  });
};

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
