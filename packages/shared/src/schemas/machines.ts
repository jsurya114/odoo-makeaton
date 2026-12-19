// Input rules and response shapes for the machinery module: staff add the fleet, each engine with the hours
// between its services, and record a service when it is done. The same rules run on the form and in the API.

import { z } from 'zod';
import { MACHINE_STATUSES } from '../enums.ts';
import { listQuerySchema } from '../pagination.ts';
import { idSchema } from './common.ts';
import { meterReadingSchema } from './job-cards.ts';

export const MAX_SERVICE_INTERVAL_HOURS = 5_000;

/** An empty box on a form means "not given". */
const blankToUndefined = (value: unknown) =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;
const blankToNull = (value: unknown) => (typeof value === 'string' && value.trim() === '' ? null : value);

const optional = <T extends z.ZodType>(schema: T) => z.preprocess(blankToUndefined, schema.optional());
/** In an update, "not given" leaves the value alone and an empty box clears it. */
const clearable = <T extends z.ZodType>(schema: T) => z.preprocess(blankToNull, schema.nullable().optional());

export const machineCodeSchema = z
  .string({ error: 'Enter a machine code' })
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9-]{1,19}$/, {
    error: 'Use 2 to 20 letters, numbers or dashes, for example TR-09',
  });

const intervalSchema = z.preprocess(
  (value) => (typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value.trim()) : value),
  z
    .number({ error: 'Enter the hours between services' })
    .int({ error: 'Enter a whole number of hours' })
    .min(1, { error: 'Enter at least 1 hour' })
    .max(MAX_SERVICE_INTERVAL_HOURS, { error: `Enter at most ${MAX_SERVICE_INTERVAL_HOURS} hours` }),
);

const makeModelSchema = z.string().trim().min(1).max(100, { error: 'Use at most 100 characters' });
const purchasedOnSchema = z.iso.date({ error: 'Enter the date of purchase' });
const purchaseCostSchema = z
  .string({ error: 'Enter the cost in rupees' })
  .trim()
  .regex(/^\d{1,10}(\.\d{1,2})?$/, { error: 'Enter the cost as a number with up to 2 decimals' });

export const machineCreateSchema = z
  .object({
    code: machineCodeSchema,
    machineTypeId: idSchema,
    makeModel: optional(makeModelSchema),
    purchasedOn: optional(purchasedOnSchema),
    purchaseCost: optional(purchaseCostSchema),
    /** What the hour meter shows now. Only an engine has one. Left out, it is 0 (a new machine). */
    engineHours: optional(meterReadingSchema),
    /** The meter when it was last serviced. Left out, it is the meter now: the machine starts freshly serviced. */
    lastServiceEngineHours: optional(meterReadingSchema),
    /** Hours between services. Left out, the machine type's interval applies. Only an engine has one. */
    serviceIntervalHours: optional(intervalSchema),
  })
  .refine(
    (machine) =>
      machine.lastServiceEngineHours === undefined ||
      Number(machine.lastServiceEngineHours) <= Number(machine.engineHours ?? 0),
    { path: ['lastServiceEngineHours'], error: 'The last service cannot be after the meter reading' },
  );

export const machineUpdateSchema = z.object({
  makeModel: clearable(makeModelSchema),
  purchasedOn: clearable(purchasedOnSchema),
  purchaseCost: clearable(purchaseCostSchema),
  /** null puts the machine back on its machine type's interval. */
  serviceIntervalHours: clearable(intervalSchema),
});

export const machineServiceSchema = z.object({
  /** The meter at the service. Left out, it is the meter now. */
  engineHours: optional(meterReadingSchema),
  note: optional(z.string().trim().min(1).max(300, { error: 'Use at most 300 characters' })),
});

export const machineListQuerySchema = listQuerySchema.extend({
  machineTypeId: idSchema.optional(),
  status: z.enum(MACHINE_STATUSES, { error: 'Choose a status from the list' }).optional(),
});

export type MachineCreateInput = z.infer<typeof machineCreateSchema>;
export type MachineUpdateInput = z.infer<typeof machineUpdateSchema>;
export type MachineServiceInput = z.infer<typeof machineServiceSchema>;
export type MachineListQuery = z.infer<typeof machineListQuerySchema>;

/** One kind of machine, for the "Machine type" picker. */
export interface MachineTypeItem {
  id: number;
  code: string;
  name: string;
  hasEngine: boolean;
  /** The interval a machine of this type uses unless it has its own. Null for an implement. */
  serviceIntervalHours: number | null;
}

/** One machine of the fleet. Hours are decimal strings, as PostgreSQL numeric arrives. */
export interface MachineItem {
  id: number;
  code: string;
  machineTypeId: number;
  machineType: string;
  hasEngine: boolean;
  makeModel: string | null;
  purchasedOn: string | null;
  purchaseCost: string | null;
  status: (typeof MACHINE_STATUSES)[number];
  /** The hour meter; null for an implement, which has none. */
  engineHours: string | null;
  /** The hours between services that apply: the machine's own, else its type's. Null for an implement. */
  serviceIntervalHours: number | null;
  /** True when the machine has its own interval instead of its machine type's. */
  hasOwnInterval: boolean;
  hoursSinceService: string | null;
  /** Hours before the service, after the hours already booked. Null for an implement or a retired machine. */
  hoursLeft: string | null;
  isDue: boolean;
}
