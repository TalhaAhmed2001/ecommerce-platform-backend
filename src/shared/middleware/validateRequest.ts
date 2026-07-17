import type { RequestHandler } from 'express';
import type { ZodSchema } from 'zod';
import { AppError } from '../errors/AppError.js';

type RequestSchemas = {
  body?: ZodSchema;
  params?: ZodSchema;
  query?: ZodSchema;
};

export const validateRequest =
  (schemas: RequestSchemas): RequestHandler =>
  (req, _res, next) => {
    const errors: Record<string, unknown> = {};

    for (const [key, schema] of Object.entries(schemas)) {
      if (!schema) {
        continue;
      }

      const result = schema.safeParse(req[key as keyof RequestSchemas]);
      if (!result.success) {
        errors[key] = result.error.flatten();
        continue;
      }

      Object.defineProperty(req, key, {
        value: result.data,
        writable: true,
        configurable: true,
        enumerable: true
      });
    }

    if (Object.keys(errors).length > 0) {
      next(new AppError('Validation failed', 400, errors));
      return;
    }

    next();
  };
