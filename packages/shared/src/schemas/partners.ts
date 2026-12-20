// Input rules and response shapes for partners: signing up, listing equipment for the office to approve,
// and the wallet of what their machines earned. The same rules run on the forms and in the API.

import { z } from 'zod';
import { todayInIst } from '../board.ts';
import { EQUIPMENT_CONDITIONS, EQUIPMENT_STATUSES, PAYMENT_METHODS } from '../enums.ts';
import type { EquipmentCondition, EquipmentStatus, PaymentMethod } from '../enums.ts';
import { listQuerySchema } from '../pagination.ts';
import { MAX_SECRET_LENGTH, withConfirmation } from './auth.ts';
import { idSchema, positiveMoneySchema } from './common.ts';
import { phoneSchema } from './farmers.ts';
import { meterReadingSchema } from './job-cards.ts';

export const MIN_PARTNER_PASSWORD_LENGTH = 8;
export const MAX_EQUIPMENT_QUANTITY = 20;
export const DEFAULT_PARTNER_SHARE = 70;

/** An empty box on a form means "not given". */
const blankToUndefined = (value: unknown) =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;
const optional = <T extends z.ZodType>(schema: T) => z.preprocess(blankToUndefined, schema.optional());
/** Forms send numbers as text; only digit-only text becomes a number. */
const wholeNumber = (value: unknown) =>
  typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value.trim()) : value;

const upiSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9._-]{2,64}@[A-Za-z]{2,64}$/, { error: 'Enter a UPI id such as name@bank' });

// ---------- Sign up ----------

export const partnerSignupSchema = z.object({
  fullName: z
    .string({ error: 'Enter your name' })
    .trim()
    .min(1, { error: 'Enter your name' })
    .max(100, { error: 'Use at most 100 characters' }),
  phone: phoneSchema,
  password: z
    .string({ error: 'Choose a password' })
    .min(MIN_PARTNER_PASSWORD_LENGTH, { error: `Use at least ${MIN_PARTNER_PASSWORD_LENGTH} characters` })
    .max(MAX_SECRET_LENGTH, { error: 'That password is too long' }),
  villageId: optional(idSchema),
  upiId: optional(upiSchema),
});

// ---------- Equipment ----------

export const equipmentCreateSchema = z
  .object({
    machineTypeId: idSchema,
    makeModel: z
      .string({ error: 'Enter the make and model' })
      .trim()
      .min(1, { error: 'Enter the make and model' })
      .max(100, { error: 'Use at most 100 characters' }),
    quantity: z.preprocess(
      wholeNumber,
      z
        .number({ error: 'Enter how many you have' })
        .int({ error: 'Enter a whole number' })
        .min(1, { error: 'At least 1' })
        .max(MAX_EQUIPMENT_QUANTITY, { error: `At most ${MAX_EQUIPMENT_QUANTITY}` }),
    ),
    purchaseYear: optional(
      z.preprocess(
        wholeNumber,
        z
          .number({ error: 'Enter the year, for example 2021' })
          .int({ error: 'Enter the year, for example 2021' })
          .min(1950, { error: 'Enter a year from 1950' })
          .refine((year) => year <= Number(todayInIst().slice(0, 4)), {
            error: 'The year cannot be in the future',
          }),
      ),
    ),
    registrationNo: optional(z.string().trim().toUpperCase().max(20, { error: 'Use at most 20 characters' })),
    condition: z.enum(EQUIPMENT_CONDITIONS, { error: 'Choose the condition' }),
    /** What the hour meter shows now. Only an engine has one. */
    engineHours: optional(meterReadingSchema),
    lastServiceOn: optional(
      z.iso
        .date({ error: 'Enter the date of the last service' })
        .refine((day) => day <= todayInIst(), { error: 'The last service cannot be in the future' }),
    ),
    lastServiceEngineHours: optional(meterReadingSchema),
    notes: optional(z.string().trim().max(500, { error: 'Use at most 500 characters' })),
  })
  .refine(
    (item) =>
      item.lastServiceEngineHours === undefined ||
      (item.engineHours !== undefined && Number(item.lastServiceEngineHours) <= Number(item.engineHours)),
    { path: ['lastServiceEngineHours'], error: 'The last service cannot be past the meter reading' },
  );

export const equipmentListQuerySchema = listQuerySchema.omit({ q: true }).extend({
  status: z.enum(EQUIPMENT_STATUSES).optional(),
});

export const equipmentApproveSchema = z.object({
  sharePercent: z.preprocess(
    wholeNumber,
    z
      .number({ error: 'Enter the partner’s share' })
      .int({ error: 'Enter a whole percentage' })
      .min(1, { error: 'At least 1%' })
      .max(100, { error: 'At most 100%' }),
  ),
});

export const equipmentRejectSchema = z.object({
  reason: z
    .string({ error: 'Say why it is rejected' })
    .trim()
    .min(3, { error: 'Say why it is rejected' })
    .max(300, { error: 'Use at most 300 characters' }),
});

// ---------- Wallet and payouts ----------

export const payoutCreateSchema = z
  .object({
    amount: positiveMoneySchema,
    paidOn: z.iso
      .date({ error: 'Enter the date it was paid' })
      .refine((day) => day <= todayInIst(), { error: 'The date cannot be in the future' }),
    method: z.enum(PAYMENT_METHODS, { error: 'Choose how it was paid' }),
    reference: optional(z.string().trim().max(100, { error: 'Use at most 100 characters' })),
  })
  .refine((payout) => payout.method === 'cash' || payout.reference !== undefined, {
    path: ['reference'],
    error: 'Enter the UPI or bank reference',
  });

export const partnerListQuerySchema = listQuerySchema;
export const walletListQuerySchema = listQuerySchema.omit({ q: true });

/** The sign-up form asks for the password twice. */
export const partnerSignupFormSchema = withConfirmation(partnerSignupSchema, 'password');

export type PartnerSignupInput = z.infer<typeof partnerSignupSchema>;
export type PartnerSignupFormInput = z.infer<typeof partnerSignupFormSchema>;
export type EquipmentCreateInput = z.infer<typeof equipmentCreateSchema>;
export type EquipmentListQuery = z.infer<typeof equipmentListQuerySchema>;
export type EquipmentApproveInput = z.infer<typeof equipmentApproveSchema>;
export type EquipmentRejectInput = z.infer<typeof equipmentRejectSchema>;
export type PayoutCreateInput = z.infer<typeof payoutCreateSchema>;
export type PartnerListQuery = z.infer<typeof partnerListQuerySchema>;
export type WalletListQuery = z.infer<typeof walletListQuerySchema>;

/** A listing, as the partner and the office see it. Money and meters are decimal strings. */
export interface EquipmentItem {
  id: number;
  partnerId: number;
  partnerName: string;
  machineTypeId: number;
  machineType: string;
  makeModel: string;
  quantity: number;
  purchaseYear: number | null;
  registrationNo: string | null;
  condition: EquipmentCondition;
  engineHours: string | null;
  lastServiceOn: string | null;
  lastServiceEngineHours: string | null;
  notes: string | null;
  status: EquipmentStatus;
  sharePercent: string | null;
  rejectReason: string | null;
  createdAt: string;
  reviewedAt: string | null;
  /** The machine codes its units got when approved, for example ["TR-09"]. */
  machineCodes: string[];
}

export interface Wallet {
  earned: string;
  paidOut: string;
  balance: string;
}

/** One bill line a partner machine earned from. */
export interface WalletLine {
  invoiceLineId: number;
  invoiceNo: string;
  issuedOn: string;
  machineCode: string;
  description: string;
  lineAmount: string;
  machines: number;
  sharePercent: string;
  partnerAmount: string;
}

export interface PayoutItem {
  id: number;
  amount: string;
  paidOn: string;
  method: PaymentMethod;
  reference: string | null;
}

/** A partner in the office list, with their balance. */
export interface PartnerSummary extends Wallet {
  id: number;
  fullName: string;
  phone: string;
  village: string | null;
  upiId: string | null;
  isActive: boolean;
}
