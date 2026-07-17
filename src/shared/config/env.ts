import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const booleanFromString = z
  .string()
  .transform((value) => value.toLowerCase())
  .pipe(z.enum(['true', 'false']))
  .transform((value) => value === 'true');

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']),
    PORT: z.coerce.number().int().positive(),
    DATABASE_URL: z.string().min(1),
    ACCESS_TOKEN_SECRET: z.string().min(1),
    REFRESH_TOKEN_SECRET: z.string().min(1),
    ACCESS_TOKEN_EXPIRES_IN: z.string().min(1),
    REFRESH_TOKEN_EXPIRES_IN: z.string().min(1),
    COOKIE_SECURE: booleanFromString,
    COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),
    FRONTEND_ORIGIN: z.string().url().default('http://localhost:5173')
  })
  .superRefine((value, ctx) => {
    if (value.COOKIE_SAME_SITE === 'none' && !value.COOKIE_SECURE) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['COOKIE_SECURE'],
        message: 'COOKIE_SECURE must be true when COOKIE_SAME_SITE is none'
      });
    }
  });

export const env = envSchema.parse(process.env);
