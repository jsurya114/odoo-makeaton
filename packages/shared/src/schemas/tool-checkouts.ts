// Tool checkout inputs are shared by the API and tools desk forms.

import { z } from 'zod';
import { TOOL_CONDITIONS } from '../enums.ts';
import { listQuerySchema } from '../pagination.ts';

const idSchema = z.preprocess(
  (value) => (typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value.trim()) : value),
  z.number().int().positive(),
);

const damageAmountSchema = z
  .string()
  .regex(/^\d{1,6}(?:\.\d{1,2})?$/, 'Enter an amount with up to 2 decimals');

export const toolCheckoutCreateSchema = z.object({
  toolId: idSchema,
  farmerId: idSchema,
  bookingId: idSchema.optional(),
  dueBackAt: z.iso.datetime({ offset: true }),
  conditionOut: z.enum(['good', 'worn']),
});

const hasDamageCharge = (value: string) => !/^0+(?:\.0{1,2})?$/.test(value);

export const toolCheckoutReturnSchema = z
  .object({
    conditionIn: z.enum(TOOL_CONDITIONS),
    damageNote: z.string().trim().max(500).optional(),
    damageCharge: damageAmountSchema.default('0.00'),
  })
  .refine((value) => !hasDamageCharge(value.damageCharge) || Boolean(value.damageNote), {
    path: ['damageNote'],
    message: 'Explain the damage charge',
  })
  .refine(
    (value) =>
      !['damaged', 'lost'].includes(value.conditionIn) ||
      (hasDamageCharge(value.damageCharge) && Boolean(value.damageNote)),
    { path: ['damageNote'], message: 'Record the damage and its charge' },
  );

export const toolCheckoutListQuerySchema = listQuerySchema.extend({
  status: z.enum(['out', 'overdue', 'returned']).default('out'),
});

export const toolCheckoutIdParamsSchema = z.object({ id: idSchema });

export type ToolCheckoutCreateInput = z.infer<typeof toolCheckoutCreateSchema>;
export type ToolCheckoutReturnInput = z.infer<typeof toolCheckoutReturnSchema>;
export type ToolCheckoutListQuery = z.infer<typeof toolCheckoutListQuerySchema>;
