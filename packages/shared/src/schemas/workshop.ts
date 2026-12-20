// Input rules and response shapes for the workshop (PS-19, PS-20): service due and spare parts. A breakdown is
// reported through the booking engine (bookings.ts).

import { z } from 'zod';
import { listQuerySchema } from '../pagination.ts';

// Query strings carry booleans as text; only "true" and "false" are accepted.
const flagSchema = z
  .enum(['true', 'false'], { error: 'Use true or false' })
  .default('false')
  .transform((value) => value === 'true');

export const serviceDueQuerySchema = listQuerySchema.extend({
  /** true: only engines at or past their service. */
  dueOnly: flagSchema,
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
