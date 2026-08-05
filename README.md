# E-Commerce Platform Backend

Production-style e-commerce backend built as a modular monolith first, with module boundaries designed so selected areas can be extracted into microservices later.

Related frontend repository: https://github.com/TalhaAhmed2001/ecommerce-platform-frontend

## Stack

- Node.js
- TypeScript
- Express
- PostgreSQL
- Prisma
- Zod
- JWT access tokens and refresh token rotation
- Vitest + Supertest

## Current Scope

Implemented foundation:

- Health check
- Email/password registration
- Login
- Authenticated `/me`
- Logout
- JWT access-token cookies
- Refresh-token rotation with hashed refresh-session storage
- Centralized request validation and error handling

Not implemented yet:

- Catalog
- Inventory
- Cart
- Orders
- Payments
- Notifications
- Microservices

## Architecture

The backend follows a feature/module-based structure:

```text
src/
  modules/
    auth/
    users/
  shared/
    config/
    db/
    errors/
    middleware/
    security/
    utils/
```

Routes and controllers stay thin. Business logic belongs in services. Prisma access belongs behind repositories. Shared infrastructure such as env validation, error handling, middleware, hashing, and token helpers lives under `src/shared`.

Project-specific agent guidance is documented in `AGENTS.md`.

## Environment

Create a local `.env` from `.env.example` and set real values:

```bash
cp .env.example .env
```

Required variables:

```text
NODE_ENV
PORT
DATABASE_URL
ACCESS_TOKEN_SECRET
REFRESH_TOKEN_SECRET
ACCESS_TOKEN_EXPIRES_IN
REFRESH_TOKEN_EXPIRES_IN
COOKIE_SECURE
COOKIE_SAME_SITE
FRONTEND_ORIGIN
```

Admin seed variables:

```text
ADMIN_EMAIL
ADMIN_PASSWORD
```

`ADMIN_PASSWORD` must be at least 8 characters. These values are only used when running the admin seed and are not required to start the application.

For local frontend development, use:

```text
PORT=4000
FRONTEND_ORIGIN=http://localhost:5173
COOKIE_SECURE=false
COOKIE_SAME_SITE=lax
```

For cross-site production deployments, use secure cookies:

```text
COOKIE_SECURE=true
COOKIE_SAME_SITE=none
```

## Commands

Install dependencies:

```bash
npm install
```

Run in development:

```bash
npm run dev
```

Build:

```bash
npm run build
```

Start built app:

```bash
npm start
```

Generate Prisma client:

```bash
npm run prisma:generate
```

Run migrations:

```bash
npm run prisma:migrate
```

Create or update the configured admin user and sample catalog:

```bash
npm run prisma:seed
```

The seed is idempotent. If `ADMIN_EMAIL` already belongs to a customer, that account is promoted to an active admin, its password is updated from `ADMIN_PASSWORD`, and its existing refresh sessions are revoked. Three active sample products are created with inventory; rerunning the seed preserves later stock changes.

Run tests:

```bash
npm test
```

Integration tests load local test configuration from `.env.test` when present, then fall back to safe defaults.
Create `.env.test` from `.env.test.example` when your local PostgreSQL credentials differ from the defaults.
