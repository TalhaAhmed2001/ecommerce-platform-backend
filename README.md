# E-Commerce Platform Backend

Production-style e-commerce backend built as a modular monolith first, with module boundaries designed so selected areas can be extracted into microservices later.

Related frontend repository: https://github.com/TalhaAhmed2001/ecommerce-platform-frontend

Infrastructure and full-stack Docker Compose setup: [ecommerce-platform-infra](https://github.com/TalhaAhmed2001/ecommerce-platform-infra)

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

Implemented:

- Health check
- Email/password registration, login, current-user lookup, and logout
- JWT access-token cookies and refresh-token rotation with hashed refresh sessions
- Customer and administrator roles, including active-user validation for checkout and payment actions
- Public product listing, product lookup, and search
- Administrator product creation, listing, and status updates
- Public inventory availability and administrator stock management
- Inventory reservations with release, commit, and expiry transitions
- Checkout using untrusted product identifiers and quantities, with authoritative product, price, and stock validation
- Customer order history and order details with immutable item snapshots
- Fake payment success and failure transitions
- Transactional stock reservation, release, and commit behavior across checkout and payment changes
- Centralized request validation and error handling
- Integration tests for health, authentication, catalog, inventory, orders, and payments

Intentionally not implemented yet:

- Backend-managed cart
- Real payment-provider integration
- Notifications
- Queues and asynchronous workers
- Production observability
- Kubernetes and CI/CD infrastructure
- Microservices

The application remains a modular monolith. Modules should only be extracted into services after their boundaries and operational requirements are proven.

## Architecture

The backend follows a feature/module-based structure:

```text
src/
  modules/
    auth/
    catalog/
    inventory/
    orders/
    payments/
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

## Checkout and Payment Flow

The frontend cart is intentionally local and untrusted. Checkout accepts only product identifiers and quantities. The backend loads current product data, validates active status and stock, calculates authoritative totals, creates item snapshots, and reserves inventory in one transaction.

A new order starts in `PAYMENT_PENDING` with a fake `PENDING` payment. Simulating success confirms the order and commits its reservations. Simulating failure fails the order and releases its reservations. Pending orders are reconciled to `EXPIRED` when their reservation window has elapsed.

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

Seed variables:

```text
ADMIN_EMAIL
ADMIN_PASSWORD
CUSTOMER_EMAIL
CUSTOMER_PASSWORD
```

Both passwords must be at least 8 characters. The customer variables are optional, but must be provided together and use an email different from the administrator. These values are only used when running the seed and are not required to start the application. Use local demo credentials and keep them out of Git.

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

Create or update the configured admin user, optional customer, and sample catalog:

```bash
npm run prisma:seed
```

The seed is idempotent. If `ADMIN_EMAIL` already belongs to a customer, that account is promoted to an active admin, its password is updated from `ADMIN_PASSWORD`, and its existing refresh sessions are revoked. Three active sample products are created with inventory; rerunning the seed preserves later stock changes.

If customer credentials are configured, the seed creates an active `CUSTOMER` account. An existing customer account is preserved, including its password and status. An email belonging to an administrator is rejected.

For the Docker Compose stack, run from the workspace root after starting the stack:

```bash
docker compose run --rm --build migrate npm run prisma:seed
```

The seed uses the container database and persists its records in the PostgreSQL volume. Run it explicitly when initializing a fresh database.

Run tests:

```bash
npm test
```

Integration tests load local test configuration from `.env.test` when present, then fall back to safe defaults.
Create `.env.test` from `.env.test.example` when your local PostgreSQL credentials differ from the defaults.
