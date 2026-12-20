// Tool checkout inputs are shared by the API and tools desk forms.

import { z } from 'zod';
import {
  PAYMENT_METHODS,
  TOOL_CHECK_ITEMS,
  TOOL_CONDITIONS,
  type PaymentMethod,
  type ToolCheckItem,
  type ToolCondition,
} from '../enums.ts';
import { listQuerySchema } from '../pagination.ts';
import { idSchema } from './common.ts';

const damageAmountSchema = z
  .string()
  .regex(/^\d{1,6}(?:\.\d{1,2})?$/, 'Enter an amount with up to 2 decimals');

/** One checklist item: fine, or what is wrong with it. */
const checkSchema = z
  .object({
    item: z.enum(TOOL_CHECK_ITEMS),
    isOk: z.boolean(),
    note: z.string().trim().max(200).optional(),
  })
  .refine((check) => check.isOk || Boolean(check.note), { path: ['note'], message: 'Say what is wrong' });

/** The whole checklist: every item exactly once. */
export const inspectionSchema = z
  .array(checkSchema)
  .refine(
    (checks) =>
      checks.length === TOOL_CHECK_ITEMS.length &&
      TOOL_CHECK_ITEMS.every((item) => checks.some((check) => check.item === item)),
    { message: 'Check every item' },
  );

const methodSchema = z.enum(PAYMENT_METHODS).default('cash');
const referenceSchema = z.string().trim().max(100).optional();
const needsUpiReference = (method: PaymentMethod, reference: string | undefined) =>
  method !== 'upi' || Boolean(reference);

export const toolCheckoutCreateSchema = z
  .object({
    toolId: idSchema,
    farmerId: idSchema,
    bookingId: idSchema.optional(),
    dueBackAt: z.iso.datetime({ offset: true, error: 'Choose the day and time it comes back' }),
    conditionOut: z.enum(['good', 'worn']),
    inspection: inspectionSchema,
    /** How the farmer paid the deposit. Ignored for a tool that takes no deposit. */
    depositMethod: methodSchema,
    depositReference: referenceSchema,
  })
  .refine((value) => needsUpiReference(value.depositMethod, value.depositReference), {
    path: ['depositReference'],
    message: 'Enter the UPI reference',
  });

/** Before lending: what the hire and the deposit come to. */
export const toolQuoteQuerySchema = z.object({
  farmerId: idSchema,
  dueBackAt: z.iso.datetime({ offset: true }),
});

const hasDamageCharge = (value: string) => !/^0+(?:\.0{1,2})?$/.test(value);

export const toolCheckoutReturnSchema = z
  .object({
    conditionIn: z.enum(TOOL_CONDITIONS),
    damageNote: z.string().trim().max(500).optional(),
    damageCharge: damageAmountSchema.default('0.00'),
    inspection: inspectionSchema,
    /** How the rest of the deposit is handed back. Ignored when nothing is left to refund. */
    refundMethod: methodSchema,
    refundReference: referenceSchema,
  })
  .refine((value) => needsUpiReference(value.refundMethod, value.refundReference), {
    path: ['refundReference'],
    message: 'Enter the UPI reference',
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
export const toolIdParamsSchema = z.object({ id: idSchema });

export type ToolCheckoutCreateInput = z.infer<typeof toolCheckoutCreateSchema>;
export type ToolCheckoutReturnInput = z.infer<typeof toolCheckoutReturnSchema>;
export type ToolCheckoutListQuery = z.infer<typeof toolCheckoutListQuerySchema>;
export type AvailableToolsQuery = z.infer<typeof availableToolsQuerySchema>;
export type ToolQuoteQuery = z.infer<typeof toolQuoteQuerySchema>;
export type ToolCheckInput = z.infer<typeof checkSchema>;

/** The hire for the agreed days and the deposit to take now. Money is decimal text. */
export interface ToolQuote {
  dailyRate: string;
  hireDays: number;
  /** Billed when the tool comes back. */
  hireAmount: string;
  /** Taken now, and settled when the tool comes back. */
  depositAmount: string;
}

/** One checklist answer, as the tool went out or came back. */
export interface ToolInspectionItem {
  stage: 'out' | 'in';
  item: ToolCheckItem;
  isOk: boolean;
  note: string | null;
}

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
  depositMethod: PaymentMethod | null;
  depositReference: string | null;
  refundMethod: PaymentMethod | null;
  refundReference: string | null;
  /** The checklist, out first, in the order of TOOL_CHECK_ITEMS. */
  inspection: ToolInspectionItem[];
  isOverdueNow: boolean;
  lateDays: number;
  lateFee: string;
  refundDue: string;
  shortfallToKhata: string;
  /** The bill made when the tool came back. */
  invoiceId: number | null;
  invoiceNo: string | null;
}
