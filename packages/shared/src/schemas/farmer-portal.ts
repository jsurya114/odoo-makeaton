// Input rules and response shapes for the farmer's own portal: sign up, book a machine, follow the work.
// The same rules run in the web forms and in the API.

import { z } from 'zod';
import { listQuerySchema } from '../pagination.ts';
import { MAX_SECRET_LENGTH, withConfirmation } from './auth.ts';
import { bookingCreateSchema } from './bookings.ts';
import { farmerCreateSchema } from './farmers.ts';

/** Longer than an operator's PIN: anyone on the internet can try a farmer's login. */
export const MIN_FARMER_PIN_LENGTH = 6;
/** A farmer can have this many bookings waiting at once, so one login cannot fill the fair queue. */
export const MAX_WAITING_BOOKINGS = 5;

const farmerPinSchema = z
  .string({ error: 'Choose a PIN' })
  .min(MIN_FARMER_PIN_LENGTH, { error: `Use at least ${MIN_FARMER_PIN_LENGTH} digits or letters` })
  .max(MAX_SECRET_LENGTH, { error: 'That PIN is too long' });

/** A new farmer asks for a login. There is no PIN here: the office gives it when it calls the number. */
export const farmerSignupSchema = farmerCreateSchema.omit({ farmerGroupId: true });

/** The office gives a farmer a login, or a new PIN when they forgot theirs. */
export const farmerAccessSchema = z.object({ pin: farmerPinSchema });

/** The office types the farmer's new PIN twice. */
export const farmerAccessFormSchema = withConfirmation(farmerAccessSchema, 'pin');

/** A farmer asks for a machine. There is no slot: the booking joins the fair queue and the office places it. */
export const portalBookingSchema = bookingCreateSchema
  .pick({ fieldId: true, serviceId: true, crop: true, estimatedQuantity: true })
  .extend({ preferredDate: z.iso.date({ error: 'Choose the day you want the work' }) });

export const portalListQuerySchema = listQuerySchema.omit({ q: true });

export type FarmerSignupInput = z.infer<typeof farmerSignupSchema>;
export type FarmerAccessInput = z.infer<typeof farmerAccessSchema>;
export type FarmerAccessFormInput = z.infer<typeof farmerAccessFormSchema>;
export type PortalBookingInput = z.infer<typeof portalBookingSchema>;
export type PortalListQuery = z.infer<typeof portalListQuerySchema>;

/** Whether a farmer can sign in, for the office. `waiting`: they signed up and nobody has called them yet. */
export interface FarmerAccess {
  status: 'none' | 'waiting' | 'active';
  since: string | null;
}

/**
 * Where a booking stands for the farmer: waiting in the queue, given a slot, being worked on, waiting for their
 * answer, disagreed with, confirmed, or cancelled.
 */
export const PORTAL_STAGES = [
  'queued',
  'scheduled',
  'working',
  'to_confirm',
  'disputed',
  'confirmed',
  'cancelled',
] as const;
export type PortalStage = (typeof PORTAL_STAGES)[number];

/** One of the farmer's own bookings. Money and areas are decimal text. */
export interface PortalBooking {
  id: number;
  stage: PortalStage;
  serviceName: string;
  serviceNameHi: string | null;
  billingUnit: 'hour' | 'acre' | 'day';
  quotedRate: string;
  estimatedQuantity: string;
  preferredDate: string;
  fieldLabel: string | null;
  areaAcres: string | null;
  /** Place in the service's queue while waiting. */
  queuePosition: number | null;
  startsAt: string | null;
  endsAt: string | null;
  machineCodes: string[];
  operatorName: string | null;
  operatorPhone: string | null;
  jobCardId: number | null;
  cancelReason: string | null;
}
