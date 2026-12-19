// Authentication credentials shared by the API validator and the web login form.
import { z } from 'zod';
import { phoneSchema } from './farmers.ts';

const passwordCredentialsSchema = z
  .object({
    phone: phoneSchema,
    password: z.string({ error: 'Enter a password' }).min(1, { error: 'Enter a password' }),
  })
  .strict();

const pinCredentialsSchema = z
  .object({
    phone: phoneSchema,
    pin: z.string({ error: 'Enter a PIN' }).min(1, { error: 'Enter a PIN' }),
  })
  .strict();

export const authLoginSchema = z.union([passwordCredentialsSchema, pinCredentialsSchema]);
export type AuthLoginInput = z.infer<typeof authLoginSchema>;
