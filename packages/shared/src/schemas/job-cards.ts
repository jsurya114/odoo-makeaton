// Input rules and response shapes for the operator's job card, cash from the field and fuel fills
// (PS-11 to PS-15). The same rules run on the phone form and in the API.

import { z } from 'zod';
import { listQuerySchema } from '../pagination.ts';
import { idSchema, positiveMoneySchema } from './common.ts';

const METER_PATTERN = /^\d{1,8}(\.\d)?$/;
const AREA_PATTERN = /^\d{1,5}(\.\d{1,2})?$/;
export const MAX_DOWNTIME_MINUTES = 1_440;
export const MAX_FUEL_LITRES = 500;
/** Photos of the finished field on one job card. */
export const MAX_JOB_PHOTOS = 10;

const asText = (value: unknown) => (typeof value === 'number' ? String(value) : value);

/** An hour-meter reading with one decimal, as printed on the dial: "1204.5". */
export const meterReadingSchema = z.preprocess(
  asText,
  z
    .string({ error: 'Enter the meter reading' })
    .trim()
    .regex(METER_PATTERN, { error: 'Enter the meter reading with at most 1 decimal, for example 1204.5' }),
);

const timeSchema = z.iso.datetime({ offset: true, error: 'Enter the time as a date and time' });

export const jobCardStartSchema = z.object({
  bookingId: idSchema,
  hourMeterStart: meterReadingSchema,
  // When the operator really started. Left out, it means now. Needed when a draft written offline is sent later.
  startedAt: timeSchema.optional(),
  // The id the phone gave this start while offline. Sending the same start twice, as a weak signal can, saves one card.
  clientUuid: z.uuid({ error: 'The offline id is not valid' }).optional(),
});

export const jobCardFinishSchema = z
  .object({
    hourMeterEnd: meterReadingSchema,
    endedAt: timeSchema.optional(),
    downtimeMinutes: z
      .preprocess(
        (value) => (typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value.trim()) : value),
        z
          .number({ error: 'Enter the stuck time in minutes' })
          .int({ error: 'Enter whole minutes' })
          .min(0, { error: 'Stuck time cannot be negative' })
          .max(MAX_DOWNTIME_MINUTES, { error: 'Stuck time cannot be more than a day' }),
      )
      .default(0),
    downtimeReason: z.string().trim().max(200, { error: 'Keep the reason under 200 characters' }).optional(),
    areaCoveredAcres: z.preprocess(
      asText,
      z
        .string({ error: 'Enter the area covered' })
        .trim()
        .regex(AREA_PATTERN, { error: 'Enter the area as a number with up to 2 decimals' })
        .refine((area) => Number(area) > 0, { error: 'The area must be more than 0' })
        .refine((area) => Number(area) <= 500, { error: 'A field can be at most 500 acres' }),
    ),
  })
  // The database holds the same rule (downtime_is_explained); this gives the message beside the field.
  .refine(
    (job) => job.downtimeMinutes === 0 || (job.downtimeReason !== undefined && job.downtimeReason.length > 0),
    {
      error: 'Say why the machine was stuck',
      path: ['downtimeReason'],
    },
  );

export const jobCardDisputeSchema = z.object({
  note: z
    .string({ error: 'Write what the farmer disagrees with' })
    .trim()
    .min(1, { error: 'Write what the farmer disagrees with' })
    .max(300, { error: 'Keep the note under 300 characters' }),
});

/** Staff and the owner may look at any operator's day; an operator always sees their own. */
/** A page of one job card's photos (at most MAX_JOB_PHOTOS, so one page is enough). */
export const photoListQuerySchema = listQuerySchema.omit({ q: true });

export const jobListQuerySchema = listQuerySchema.omit({ q: true }).extend({
  date: z.iso.date({ error: 'Enter a date like 2026-12-19' }).optional(),
  operatorId: idSchema.optional(),
});

export const fieldCashSchema = z.object({ jobCardId: idSchema, amount: positiveMoneySchema });

export const fieldCashListQuerySchema = listQuerySchema.omit({ q: true });

export const fuelFillSchema = z.object({
  machineId: idSchema,
  jobCardId: idSchema.optional(),
  litres: z.preprocess(
    asText,
    z
      .string({ error: 'Enter the litres' })
      .trim()
      .regex(/^\d{1,3}(\.\d)?$/, { error: 'Enter the litres with at most 1 decimal' })
      .refine((litres) => Number(litres) > 0, { error: 'The litres must be more than 0' })
      .refine((litres) => Number(litres) <= MAX_FUEL_LITRES, {
        error: `A single fill is at most ${MAX_FUEL_LITRES} litres`,
      }),
  ),
  amount: positiveMoneySchema,
  engineHoursAtFill: meterReadingSchema,
});

export const fuelListQuerySchema = listQuerySchema
  .omit({ q: true })
  .extend({ machineId: idSchema.optional() });

export type JobCardStartInput = z.infer<typeof jobCardStartSchema>;
export type JobCardFinishInput = z.infer<typeof jobCardFinishSchema>;
export type JobCardDisputeInput = z.infer<typeof jobCardDisputeSchema>;
export type JobListQuery = z.infer<typeof jobListQuerySchema>;
export type PhotoListQuery = z.infer<typeof photoListQuerySchema>;
export type FieldCashInput = z.infer<typeof fieldCashSchema>;
export type FieldCashListQuery = z.infer<typeof fieldCashListQuerySchema>;
export type FuelFillInput = z.infer<typeof fuelFillSchema>;
export type FuelListQuery = z.infer<typeof fuelListQuerySchema>;

/** One job on an operator's day (the operator_job view). */
export interface OperatorJob {
  bookingId: number;
  operatorId: number;
  startsAt: string;
  endsAt: string;
  farmerName: string;
  farmerPhone: string;
  fieldLabel: string;
  areaAcres: string;
  villageName: string;
  villageNameHi: string | null;
  serviceName: string;
  serviceNameHi: string | null;
  billingUnit: 'hour' | 'acre' | 'day';
  machineId: number;
  machineCode: string;
  machineEngineHours: string;
  jobCardId: number | null;
  /** The card's start reading, once the job has started. Lets a phone that saved the day finish it offline. */
  hourMeterStart: string | null;
  /** not_started, working, finished (waiting for the farmer) or confirmed. */
  stage: JobStage;
}

export const JOB_STAGES = ['not_started', 'working', 'finished', 'confirmed'] as const;
export type JobStage = (typeof JOB_STAGES)[number];

export interface JobCardItem {
  id: number;
  bookingId: number;
  machineId: number;
  machineCode: string;
  operatorId: number;
  startedAt: string;
  endedAt: string | null;
  hourMeterStart: string;
  hourMeterEnd: string | null;
  downtimeMinutes: number;
  downtimeReason: string | null;
  areaCoveredAcres: string | null;
  hasPhoto: boolean;
  photoCount: number;
  /** Whose job it is, for the bill. */
  farmerId: number;
  /** The bill this job is on, once billed (a void bill does not count). */
  invoiceId: number | null;
  farmerConfirmedAt: string | null;
  farmerDisputeNote: string | null;
  /** What the bill will show once the farmer confirms: hours or acres, after stuck time is taken off. */
  billableQuantity: string | null;
  billingUnit: 'hour' | 'acre' | 'day';
  quotedRate: string;
}

/** One photo of the finished field. The picture itself is at /job-cards/:id/photos/:photoId/file. */
export interface JobCardPhotoItem {
  id: number;
  jobCardId: number;
  takenAt: string;
}

export interface FieldCashItem {
  id: number;
  jobCardId: number;
  amount: string;
  collectedAt: string;
  operatorName: string;
  farmerName: string;
  handedOverAt: string | null;
}

export interface FuelFillItem {
  id: number;
  machineId: number;
  machineCode: string;
  jobCardId: number | null;
  litres: string;
  amount: string;
  engineHoursAtFill: string;
  filledAt: string;
}
