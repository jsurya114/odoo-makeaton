// Input rules and response shapes for a UPI payment a farmer reports, which the office accepts or rejects.

import { z } from 'zod';
import { listQuerySchema } from '../pagination.ts';
import { positiveMoneySchema } from './common.ts';

export const PAYMENT_CLAIM_STATUSES = ['pending', 'accepted', 'rejected'] as const;
export type PaymentClaimStatus = (typeof PAYMENT_CLAIM_STATUSES)[number];

/** A UPI reference in capitals without spaces, so the same one typed two ways is still the same. */
const upiReferenceSchema = z
  .string({ error: 'Enter the UPI reference number' })
  .transform((text) => text.replace(/\s/g, '').toUpperCase())
  .pipe(
    z.string().regex(/^[A-Z0-9]{6,35}$/, {
      error: 'Enter the UPI reference: 6 to 35 letters and numbers, as your UPI app shows it',
    }),
  );

export const paymentClaimCreateSchema = z.object({
  amount: positiveMoneySchema,
  reference: upiReferenceSchema,
});

export const paymentClaimRejectSchema = z.object({
  reason: z
    .string({ error: 'Tell the farmer why' })
    .trim()
    .min(5, { error: 'Give a reason of at least a few words' })
    .max(300, { error: 'Keep the reason under 300 characters' }),
});

export const paymentClaimListQuerySchema = listQuerySchema.omit({ q: true }).extend({
  status: z.enum(PAYMENT_CLAIM_STATUSES, { error: 'Choose a status from the list' }).optional(),
});

export type PaymentClaimCreateInput = z.infer<typeof paymentClaimCreateSchema>;
export type PaymentClaimRejectInput = z.infer<typeof paymentClaimRejectSchema>;
export type PaymentClaimListQuery = z.infer<typeof paymentClaimListQuerySchema>;

export interface PaymentClaim {
  id: number;
  farmerId: number;
  farmerName: string;
  farmerPhone: string;
  amount: string;
  reference: string;
  status: PaymentClaimStatus;
  submittedAt: string;
  reviewedAt: string | null;
  reviewedByName: string | null;
  rejectReason: string | null;
}

/** What a farmer owes, how much of it waits for the office, and what is left to pay. Decimal text. */
export interface PayableDue {
  balanceDue: string;
  pending: string;
  payable: string;
}

/** A bill as the farmer sees it. */
export interface FarmerBill {
  id: number;
  invoiceNo: string;
  issuedOn: string;
  dueOn: string;
  total: string;
  lines: { id: number; description: string; quantity: string; unit: string; rate: string; amount: string }[];
}
