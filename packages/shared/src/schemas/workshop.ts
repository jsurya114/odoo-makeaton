// Input rules and response shapes for the workshop (PS-19 to PS-21): service due, breakdowns and spare parts.

import { z } from 'zod';
import { listQuerySchema } from '../pagination.ts';
import { phoneSchema } from './farmers.ts';

/** A repair estimate further away than this is a guess, not a calendar block. */
export const MAX_REPAIR_DAYS = 30;

// Query strings carry booleans as text; only "true" and "false" are accepted.
const flagSchema = z
  .enum(['true', 'false'], { error: 'Use true or false' })
  .default('false')
  .transform((value) => value === 'true');

export const serviceDueQuerySchema = listQuerySchema.extend({
  /** true: only engines at or past their service. */
  dueOnly: flagSchema,
});

export const breakdownCreateSchema = z
  .object({
    description: z
      .string({ error: 'Say what broke' })
      .trim()
      .min(3, { error: 'Say what broke' })
      .max(500, { error: 'Keep the description under 500 characters' }),
    // When the machine should be working again. The calendar is blocked until then.
    expectedBackAt: z.iso.datetime({ offset: true, error: 'Enter when the machine should be back' }),
    mechanicName: z
      .string()
      .trim()
      .min(1)
      .max(100, { error: 'Keep the name under 100 characters' })
      .optional(),
    mechanicPhone: phoneSchema.optional(),
  })
  .refine((input) => (input.mechanicName === undefined) === (input.mechanicPhone === undefined), {
    error: 'Give the mechanic’s name and phone, or neither',
    path: ['mechanicPhone'],
  });

export const sparePartListQuerySchema = listQuerySchema.extend({
  /** true: only parts at or below their reorder level. */
  reorderOnly: flagSchema,
});

export const sparePartPurchaseSchema = z.object({
  quantity: z.preprocess(
    (value) => (typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value.trim()) : value),
    z
      .number({ error: 'Enter how many arrived' })
      .int({ error: 'Enter a whole number' })
      .min(1, { error: 'Enter at least 1' })
      .max(1000, { error: 'Enter at most 1000' }),
  ),
  unitCost: z.string().regex(/^\d{1,8}(?:\.\d{1,2})?$/, { error: 'Enter a price with up to 2 decimals' }),
});

export type ServiceDueQuery = z.infer<typeof serviceDueQuerySchema>;
export type BreakdownCreateInput = z.infer<typeof breakdownCreateSchema>;
export type SparePartListQuery = z.infer<typeof sparePartListQuerySchema>;
export type SparePartPurchaseInput = z.infer<typeof sparePartPurchaseSchema>;

/** One engine on the service due list. Hours are decimal strings, as PostgreSQL numeric arrives. */
export interface ServiceDueItem {
  machineId: number;
  code: string;
  machineType: string;
  status: string;
  engineHours: string;
  serviceIntervalHours: number;
  hoursSinceService: string;
  hoursOverdue: string;
  isDue: boolean;
  plannedHours: string;
  hoursLeft: string;
}

export interface BreakdownReport {
  maintenanceEventId: number;
  machineId: number;
  machineCode: string;
  /** Bookings the machine was scheduled for during the repair. They are back in the queue at their old place. */
  releasedBookingIds: number[];
  /** Farmers sent the delay message: those released, and those still waiting for this kind of machine. */
  farmersNotified: number;
  /** Owner, staff and the mechanic sent the alert. */
  peopleAlerted: number;
}

export interface SparePartItem {
  id: number;
  partNo: string;
  name: string;
  machineType: string;
  onHand: number;
  reorderLevel: number;
  needsReorder: boolean;
  unitCost: string;
}
