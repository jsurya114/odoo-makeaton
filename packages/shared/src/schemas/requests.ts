// Input rules and response shapes for booking requests (PS-1): calls, missed calls, voice notes and walk-ins.

import { z } from 'zod';
import { REQUEST_CHANNELS, REQUEST_STATUSES, type RequestChannel, type RequestStatus } from '../enums.ts';
import { listQuerySchema } from '../pagination.ts';
import { idSchema } from './common.ts';
import { phoneSchema } from './farmers.ts';

/** Staff can type these in by hand. The rest come from elsewhere: a missed call has its own route, a group request comes from the sarpanch flow, and a follow-up from a finished harvest. */
export const MANUAL_REQUEST_CHANNELS = ['call', 'whatsapp_voice', 'walk_in'] as const;

const noteSchema = z
  .string({ error: 'Write the note as text' })
  .trim()
  .max(500, { error: 'Keep the note under 500 characters' });

export const missedCallSchema = z.object({
  phone: phoneSchema,
  // When the call came in. Left out, it means now. The API refuses a time in the future or older than a week.
  calledAt: z.iso.datetime({ offset: true, error: 'Enter the call time as a date and time' }).optional(),
});

export const requestCreateSchema = z.object({
  channel: z.enum(MANUAL_REQUEST_CHANNELS, { error: 'Choose call, voice note or walk-in' }),
  callerPhone: phoneSchema,
  rentalServiceId: idSchema.optional(),
  note: noteSchema.optional(),
});

/** The channels the "log a contact" form offers: the manual ones, plus a missed call, which has its own route. */
export const LOGGABLE_CHANNELS = ['missed_call', ...MANUAL_REQUEST_CHANNELS] as const;

/** One form for every contact staff log by hand; the screen sends it to the route its channel needs. */
export const contactLogSchema = requestCreateSchema.pick({ callerPhone: true, note: true }).extend({
  channel: z.enum(LOGGABLE_CHANNELS, { error: 'Choose how the farmer reached us' }),
  // Missed calls only: when the call came in, as typed in a date-and-time input (India time). Empty means now.
  calledAt: z
    .string()
    .regex(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})?$/, { error: 'Enter the call time as a date and time' })
    .optional(),
});

export const requestListQuerySchema = listQuerySchema.extend({
  status: z.enum(REQUEST_STATUSES, { error: 'Choose a status from the list' }).default('new'),
  channel: z.enum(REQUEST_CHANNELS, { error: 'Choose a channel from the list' }).optional(),
});

// A caller we do not know yet needs a name and a village to become a farmer; a known one needs neither.
export const callBackSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(1, { error: 'Enter the farmer’s name' })
      .max(100, { error: 'Keep the name under 100 characters' })
      .optional(),
    villageId: idSchema.optional(),
  })
  .refine((input) => (input.fullName === undefined) === (input.villageId === undefined), {
    error: 'Give both the name and the village, or neither',
    path: ['fullName'],
  });

// PS-22: a finished harvest is followed by a straw reaper offer. The job-cards module calls this on completion;
// staff can also send it by hand.
export const strawReaperOfferSchema = z.object({ bookingId: idSchema });

export type MissedCallInput = z.infer<typeof missedCallSchema>;
export type RequestCreateInput = z.infer<typeof requestCreateSchema>;
export type RequestListQuery = z.infer<typeof requestListQuerySchema>;
export type ContactLogInput = z.infer<typeof contactLogSchema>;
export type CallBackInput = z.infer<typeof callBackSchema>;
export type StrawReaperOfferInput = z.infer<typeof strawReaperOfferSchema>;

export interface RequestItem {
  id: number;
  channel: RequestChannel;
  callerPhone: string;
  farmerId: number | null;
  farmerName: string | null;
  serviceName: string | null;
  note: string | null;
  receivedAt: string;
  status: RequestStatus;
  handledAt: string | null;
}

/** Logging a contact either starts a request or joins the caller's open one. */
/** The follow-up request of a harvest; created is false when the harvest already had one. */
export interface StrawReaperOffer {
  request: RequestItem;
  created: boolean;
}

export interface LoggedRequest {
  request: RequestItem;
  merged: boolean;
}
