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

export const SECRET_MISMATCH = 'The two entries do not match';

/**
 * A form that sets a password or PIN asks for it twice, both hidden, so a typing slip is caught before it locks
 * someone out. Only the form checks the copy: the API schemas stay as they are, and the form leaves `confirm` out
 * of what it sends.
 */
export function withConfirmation<Shape extends z.ZodRawShape, Field extends string & keyof Shape>(
  schema: z.ZodObject<Shape>,
  field: Field,
) {
  return schema
    .extend({
      confirm: z.string({ error: 'Type it again to confirm' }).min(1, { error: 'Type it again to confirm' }),
    })
    .refine(
      (values) => {
        const entered = values as Record<string, unknown>;
        return entered[field] === entered.confirm;
      },
      { path: ['confirm'], error: SECRET_MISMATCH },
    );
}
