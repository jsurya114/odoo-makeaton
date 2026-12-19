// Shared invoice, payment and khata contracts for the API and web workspace.

import { z } from 'zod';
import { cursorQuerySchema, listQuerySchema } from '../pagination.ts';

const idSchema = z.preprocess(
  (value) => (typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value.trim()) : value),
  z.number().int().positive(),
);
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

export const invoiceIdParamsSchema = z.object({ id: idSchema });

export const paymentCreateSchema = z
  .object({
    farmerId: idSchema,
    amount: moneySchema,
    method: z.enum(['cash', 'upi', 'bank_transfer']),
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
