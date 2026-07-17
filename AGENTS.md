# Backend Agent Instructions

This repository is a long-term learning and portfolio project for production-style e-commerce backend engineering. It should eventually showcase backend engineering, system design, Docker, Kubernetes, CI/CD, and observability.

## Product Direction

- Build the platform as a clean modular monolith first.
- Do not create microservices until the module boundaries and behavior are stable.
- Later, selected modules may be extracted into services when there is a clear architectural reason.
- Code quality, maintainability, and scalability are more important than implementing features quickly.

## Tech Stack

- Node.js
- TypeScript
- Express
- PostgreSQL
- Prisma
- JWT authentication with access and refresh tokens
- Docker

## Architecture Expectations

- Use a feature/module-based folder structure.
- Keep clear separation between routes, controllers, services, repositories, validation, middleware, and shared utilities.
- Keep modules independent with well-defined boundaries.
- Prefer service interfaces over tightly coupling modules when cross-module interaction grows.
- Use dependency injection where it clarifies boundaries or improves testability.
- Avoid unnecessary abstractions, but do not create technical debt that would make service extraction difficult.
- Keep consistent error handling, request validation, environment-based configuration, logging, clean naming, and production-oriented practices.

## Change Guidance

- Preserve the modular monolith unless explicitly asked to extract a service.
- Do not add catalog, cart, order, payment, notification, or infrastructure work unless the task asks for it.
- Keep diffs focused and avoid speculative rewrites.
- Follow existing naming, layout, and TypeScript style.
- Add tests for new behavior when practical.
- Treat this as public GitHub portfolio code: prefer readable, maintainable implementations over shortcuts.

## Related Repositories

- Backend repository: https://github.com/TalhaAhmed2001/ecommerce-platform-backend
- Frontend repository: https://github.com/TalhaAhmed2001/ecommerce-platform-frontend
