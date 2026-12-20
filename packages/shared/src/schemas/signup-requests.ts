// Input rules and response shapes for staff and operator sign-ups. Someone asks for an account on the sign-in
// page with their name and phone only (nobody can prove a phone is theirs on a form, so no password is taken). The
// owner calls the number, and approving sets the password they give on that call. The same rules run on the forms
// and in the API.

import { z } from 'zod';
import { SIGNUP_ROLES, SIGNUP_STATUSES } from '../enums.ts';
import type { SignupRole, SignupStatus } from '../enums.ts';
import { listQuerySchema } from '../pagination.ts';
import { MAX_SECRET_LENGTH, withConfirmation } from './auth.ts';
import { positiveMoneySchema } from './common.ts';
import { phoneSchema } from './farmers.ts';
import { MIN_PARTNER_PASSWORD_LENGTH } from './partners.ts';

export const signupRequestSchema = z.object({
  fullName: z
    .string({ error: 'Enter your name' })
    .trim()
    .min(1, { error: 'Enter your name' })
    .max(100, { error: 'Use at most 100 characters' }),
  phone: phoneSchema,
  role: z.enum(SIGNUP_ROLES, { error: 'Choose staff or operator' }),
});

export const signupListQuerySchema = listQuerySchema.omit({ q: true }).extend({
  status: z.enum(SIGNUP_STATUSES).optional(),
});

export const MAX_HOURLY_WAGE = 9999.99;

/** The password is the one the owner gives the person on the call. The wage is only needed for an operator. */
export const signupApproveSchema = z
  .object({
    password: z
      .string({ error: 'Set a password for them' })
      .min(MIN_PARTNER_PASSWORD_LENGTH, { error: `Use at least ${MIN_PARTNER_PASSWORD_LENGTH} characters` })
      .max(MAX_SECRET_LENGTH, { error: 'That password is too long' }),
    hourlyWage: z.preprocess(
      (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
      positiveMoneySchema.optional(),
    ),
  })
  .refine((input) => input.hourlyWage === undefined || Number(input.hourlyWage) <= MAX_HOURLY_WAGE, {
    path: ['hourlyWage'],
    error: 'The hourly wage is too large',
  });

export const signupRejectSchema = z.object({
  reason: z
    .string({ error: 'Say why it is rejected' })
    .trim()
    .min(3, { error: 'Say why it is rejected' })
    .max(300, { error: 'Use at most 300 characters' }),
});

/** The owner types the password twice when approving. */
export const signupApproveFormSchema = withConfirmation(signupApproveSchema, 'password');

export type SignupRequestInput = z.infer<typeof signupRequestSchema>;
export type SignupListQuery = z.infer<typeof signupListQuerySchema>;
export type SignupApproveInput = z.infer<typeof signupApproveSchema>;
export type SignupApproveFormInput = z.infer<typeof signupApproveFormSchema>;
export type SignupRejectInput = z.infer<typeof signupRejectSchema>;

/** What the owner sees. The password hash never leaves the database. */
export interface SignupRequestItem {
  id: number;
  fullName: string;
  phone: string;
  role: SignupRole;
  status: SignupStatus;
  hourlyWage: string | null;
  rejectReason: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  createdAt: string;
}
