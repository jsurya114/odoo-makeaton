// Sign-in input, shared by the API and the login screen. Staff sign in with a password and
// operators with a PIN; both are checked against the same hashed secret, so one schema serves both.

import { z } from 'zod';
import { phoneSchema } from './farmers.ts';

export const MIN_SECRET_LENGTH = 4;
export const MAX_SECRET_LENGTH = 72; // bcrypt ignores bytes past 72

export const loginSchema = z.object({
  phone: phoneSchema,
  secret: z
    .string({ error: 'Enter your password or PIN' })
    .min(MIN_SECRET_LENGTH, { error: 'Enter your password or PIN' })
    .max(MAX_SECRET_LENGTH, { error: 'That password or PIN is too long' }),
});

export type LoginInput = z.infer<typeof loginSchema>;
