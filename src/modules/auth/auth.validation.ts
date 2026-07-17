import { z } from 'zod';

export const authCredentialsSchema = z.object({
  email: z.string().email().transform((email) => email.toLowerCase()),
  password: z.string().min(8)
});

export type AuthCredentialsInput = z.infer<typeof authCredentialsSchema>;
