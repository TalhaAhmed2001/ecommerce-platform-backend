import { Prisma } from '@prisma/client';
import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { env } from '../config/env.js';
import { AppError } from './AppError.js';

export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof AppError) {
    res.status(error.statusCode).json({
      error: {
        message: error.message,
        details: error.details
      }
    });
    return;
  }

  if (error instanceof ZodError) {
    res.status(400).json({
      error: {
        message: 'Validation failed',
        details: error.flatten()
      }
    });
    return;
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') {
      res.status(409).json({ error: { message: 'Resource already exists' } });
      return;
    }
  }

  const message = env.NODE_ENV === 'production' ? 'Internal server error' : 'Internal server error';
  const response: { error: { message: string; details?: unknown } } = {
    error: { message }
  };

  if (env.NODE_ENV !== 'production') {
    response.error.details = error instanceof Error ? error.message : error;
  }

  res.status(500).json(response);
};
