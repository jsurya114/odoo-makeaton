// Shared invoice, payment and khata contracts for the API and web workspace.

import { z } from 'zod';
import { PAYMENT_METHODS } from '../enums.ts';
import { cursorQuerySchema, listQuerySchema } from '../pagination.ts';
import { idSchema } from './common.ts';

const moneySchema = z
  .string()
  .regex(/^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/, 'Enter an amount with up to 2 decimals')
  .refine((amount) => {
    if (!/^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/.test(amount)) return false;
    const [whole, fraction = ''] = amount.split('.');
    return BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, '0')) > 0n;
  }, 'Amount must be greater than zero');

export const invoiceCreateSchema = z.object({
  farmerId: idSchema,
  jobCardIds: z
    .array(idSchema)
    .min(1)
    .max(100)
    .refine((ids) => new Set(ids).size === ids.length, {
      message: 'Choose each job card once',
    }),
  dueOn: z.iso.date(),
});

export const invoiceListQuerySchema = listQuerySchema.extend({
  farmerId: idSchema.optional(),
});

export const paymentCreateSchema = z
  .object({
    farmerId: idSchema,
    amount: moneySchema,
    method: z.enum(PAYMENT_METHODS),
    reference: z.string().trim().max(100).optional(),
  })
  .refine((payment) => payment.method !== 'upi' || Boolean(payment.reference), {
    path: ['reference'],
    message: 'Enter the UPI reference',
  });

export const paymentListQuerySchema = cursorQuerySchema.extend({
  farmerId: idSchema.optional(),
});

export const khataListQuerySchema = listQuerySchema.extend({
  villageId: idSchema.optional(),
  owing: z.enum(['true', 'false']).optional(),
});

export const farmerIdParamsSchema = z.object({ farmerId: idSchema });

export type InvoiceCreateInput = z.infer<typeof invoiceCreateSchema>;
export type InvoiceListQuery = z.infer<typeof invoiceListQuerySchema>;
export type PaymentCreateInput = z.infer<typeof paymentCreateSchema>;
export type PaymentListQuery = z.infer<typeof paymentListQuerySchema>;
export type KhataListQuery = z.infer<typeof khataListQuerySchema>;

/** One farmer's khata, from the farmer_balance view. Amounts are decimal strings. */
export interface KhataItem {
  farmerId: number;
  fullName: string;
  phone: string;
  villageId: number;
  villageName: string;
  villageNameHi: string | null;
  totalBilled: string;
  totalPaid: string;
  balanceDue: string;
  oldestDueOn: string | null;
}

/** created is false when the farmer was already reminded about the same thing today. */
export interface ReminderResult {
  created: boolean;
}
