// Input rules for availability, bookings and the fair queue, shared by the API and the booking board.

import { z } from 'zod';
import { listQuerySchema } from '../pagination.ts';

const CHOOSE_FROM_LIST = 'Choose a value from the list';

// Ids arrive as text in query strings and as numbers in JSON bodies.
const idSchema = z.coerce
  .number({ error: CHOOSE_FROM_LIST })
  .int({ error: CHOOSE_FROM_LIST })
  .positive({ error: CHOOSE_FROM_LIST });

const startsAtSchema = z.iso.datetime({ offset: true, error: 'Enter the start time' });

export const MIN_JOB_HOURS = 0.5;
export const MAX_JOB_HOURS = 12;

const hoursSchema = z.coerce
  .number({ error: 'Enter the hours needed' })
  .min(MIN_JOB_HOURS, { error: 'A job needs at least half an hour' })
  .max(MAX_JOB_HOURS, { error: 'A job block is at most 12 hours; book a second block for more' })
  .multipleOf(0.5, { error: 'Use steps of half an hour' });

export const idParamsSchema = z.object({ id: idSchema });

export const availabilityQuerySchema = z.object({
  serviceId: idSchema,
  villageId: idSchema,
  startsAt: startsAtSchema,
  hours: hoursSchema,
});

export const slotSchema = z.object({ startsAt: startsAtSchema, hours: hoursSchema });

export const bookingCreateSchema = z.object({
  farmerId: idSchema,
  fieldId: idSchema,
  serviceId: idSchema,
  preferredDate: z.iso.date({ error: 'Enter the date the farmer wants the work' }),
  crop: z.enum(['soybean', 'wheat', 'other']).optional(),
  estimatedQuantity: z
    .number({ error: 'Enter the hours or acres' })
    .positive({ error: 'Enter more than zero' })
    .max(10_000, { error: 'That is too large' }),
  // When present the booking is scheduled at once; otherwise it joins the queue.
  slot: slotSchema.optional(),
  /** The request this booking answers. It becomes "booked", so the office sees nobody is still waiting for a call. */
  requestId: idSchema.optional(),
});

/**
 * The office corrects what the farmer asked for: the day they want the work, the crop, and the hours or acres. Only
 * what is sent changes. The slot, machine and field are changed in other ways (move, cancel, a new booking).
 */
export const bookingUpdateSchema = z
  .object({
    preferredDate: bookingCreateSchema.shape.preferredDate.optional(),
    crop: bookingCreateSchema.shape.crop,
    estimatedQuantity: bookingCreateSchema.shape.estimatedQuantity.optional(),
  })
  .refine((changes) => Object.values(changes).some((value) => value !== undefined), {
    error: 'Change at least one detail',
  });

export const MAX_QUEUE_PRIORITY = 9;

export const queueJumpSchema = z.object({
  priority: z
    .number({ error: 'Choose how far to move up' })
    .int({ error: 'Choose how far to move up' })
    .min(1, { error: 'Choose how far to move up' })
    .max(MAX_QUEUE_PRIORITY, { error: 'The highest priority is 9' }),
  reason: z
    .string({ error: 'Give a reason for moving this farmer up the queue' })
    .trim()
    .min(5, { error: 'Give a reason of at least a few words' })
    .max(300, { error: 'Keep the reason under 300 characters' }),
});

// Every list is paged (engineering standards section 7); q searches the farmer's name.
export const queueQuerySchema = listQuerySchema.extend({ serviceId: idSchema.optional() });

export const scheduleQuerySchema = z.object({ date: z.iso.date({ error: 'Enter a date' }) });

export type QueueQuery = z.infer<typeof queueQuerySchema>;
export type AvailabilityQuery = z.infer<typeof availabilityQuerySchema>;
export type BookingCreateInput = z.infer<typeof bookingCreateSchema>;
export type QueueJumpInput = z.infer<typeof queueJumpSchema>;

const reasonSchema = (what: string) =>
  z
    .string({ error: `Give a reason for ${what}` })
    .trim()
    .min(5, { error: 'Give a reason of at least a few words' })
    .max(300, { error: 'Keep the reason under 300 characters' });

export const cancelSchema = z.object({ reason: reasonSchema('cancelling') });

export const rescheduleSchema = z.object({
  slot: slotSchema,
  reason: reasonSchema('moving this job').optional(),
});

export const leaveSchema = z
  .object({
    from: z.iso.datetime({ offset: true, error: 'Enter when the leave starts' }),
    to: z.iso.datetime({ offset: true, error: 'Enter when the leave ends' }),
    note: z.string().trim().max(200, { error: 'Keep the note under 200 characters' }).optional(),
    // Move the operator's booked jobs to other free operators instead of refusing.
    reassign: z.boolean().default(false),
  })
  .refine((v) => new Date(v.to) > new Date(v.from), {
    error: 'The leave must end after it starts',
    path: ['to'],
  });

export const MAX_BREAKDOWN_HOURS = 240;

export const breakdownSchema = z.object({
  description: z
    .string({ error: 'Say what went wrong' })
    .trim()
    .min(3, { error: 'Say what went wrong' })
    .max(500, { error: 'Keep it under 500 characters' }),
  startsAt: startsAtSchema.optional(),
  hours: z
    .number({ error: 'Enter how long the machine will be out' })
    .min(1, { error: 'At least 1 hour' })
    .max(MAX_BREAKDOWN_HOURS, { error: 'At most 10 days; report again if it takes longer' })
    .default(24),
});

export type BookingUpdateInput = z.infer<typeof bookingUpdateSchema>;
export type CancelInput = z.infer<typeof cancelSchema>;
export type RescheduleInput = z.infer<typeof rescheduleSchema>;
export type LeaveInput = z.infer<typeof leaveSchema>;
export type BreakdownInput = z.infer<typeof breakdownSchema>;

/** An operator for the choice lists. */
export interface OperatorItem {
  id: number;
  fullName: string;
  phone: string;
}

type AffectedBooking = { bookingId: number; farmerName: string; farmerPhone: string };

/** What reporting a breakdown did to the machine's booked jobs. */
export interface BreakdownResult {
  maintenanceEventId: number;
  machine: string;
  from: string;
  to: string;
  /** Jobs another machine took over at the same time. The farmers get a text. */
  moved: (AffectedBooking & { toMachine: string })[];
  /** Jobs no machine could take over: back on the waiting list, and the farmer must be called. */
  backInQueue: AffectedBooking[];
  /** Owner and staff alerted in the outbox. */
  alerted: number;
}

/** A waiting farmer who could take a freed slot, in queue order. */
export interface SlotOfferCandidate {
  bookingId: number;
  position: number;
  farmerName: string;
  villageName: string;
  preferredDate: string;
  priority: number;
  overrideReason: string | null;
  /** True when the farmer asked for the day the slot is on. */
  sameDay: boolean;
}

/** A job slot that was cancelled or moved away, is free again, and has waiting farmers who fit it. */
export interface SlotOffer {
  machineId: number;
  machineCode: string;
  serviceId: number;
  serviceName: string;
  /** When the work itself would start, without the drive to the field. */
  startsAt: string;
  hours: number;
  candidates: SlotOfferCandidate[];
}
