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
