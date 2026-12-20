// Tool checkout inputs are shared by the API and tools desk forms.

import { z } from 'zod';
import { TOOL_CONDITIONS, type ToolCondition } from '../enums.ts';
import { listQuerySchema } from '../pagination.ts';
import { idSchema } from './common.ts';

const damageAmountSchema = z
  .string()
  .regex(/^\d{1,6}(?:\.\d{1,2})?$/, 'Enter an amount with up to 2 decimals');

export const toolCheckoutCreateSchema = z.object({
  toolId: idSchema,
  farmerId: idSchema,
  bookingId: idSchema.optional(),
  dueBackAt: z.iso.datetime({ offset: true, error: 'Choose the day and time it comes back' }),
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

/** Tools that can go out now: in use, fit for work and with nobody. `q` searches the tool code. */
export const availableToolsQuerySchema = listQuerySchema;

export const toolCheckoutIdParamsSchema = z.object({ id: idSchema });

export type ToolCheckoutCreateInput = z.infer<typeof toolCheckoutCreateSchema>;
export type ToolCheckoutReturnInput = z.infer<typeof toolCheckoutReturnSchema>;
export type ToolCheckoutListQuery = z.infer<typeof toolCheckoutListQuerySchema>;
export type AvailableToolsQuery = z.infer<typeof availableToolsQuerySchema>;

export interface AvailableTool {
  id: number;
  code: string;
  kind: string;
  condition: ToolCondition;
  depositAmount: string;
}

/** One tool with one farmer, and its settlement: live while the tool is out, final once it is back. Money is decimal text. */
export interface ToolCheckoutItem {
  id: number;
  toolId: number;
  toolCode: string;
  toolKind: string;
  farmerId: number;
  farmerName: string;
  farmerPhone: string;
  bookingId: number | null;
  checkedOutAt: string;
  dueBackAt: string;
  returnedAt: string | null;
  conditionOut: ToolCondition;
  conditionIn: ToolCondition | null;
  damageNote: string | null;
  dailyRate: string;
  /** Days from check-out to the agreed return, and their hire. Late days are charged on their own. */
  hireDays: number;
  hireAmount: string;
  damageCharge: string;
  depositAmount: string;
  depositRefunded: string | null;
  isOverdueNow: boolean;
  lateDays: number;
  lateFee: string;
  refundDue: string;
  shortfallToKhata: string;
  /** The bill made when the tool came back. */
  invoiceId: number | null;
  invoiceNo: string | null;
}
