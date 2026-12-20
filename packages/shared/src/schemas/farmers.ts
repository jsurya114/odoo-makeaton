// Input rules for farmers and their fields, used by the API's validate() and
// by the web forms, so both show the same messages.

import { z } from 'zod';
import { AREA_UNITS, LANGUAGE_CODES, type AreaUnit, type LanguageCode } from '../enums.ts';
import { listQuerySchema } from '../pagination.ts';
import { idSchema } from './common.ts';

export const PHONE_PATTERN = /^[6-9]\d{9}$/;
export const MAX_FIELD_ACRES = 500;
const MAX_ENTERED_AREA = 999_999.99;
const AREA_PATTERN = /^\d{1,6}(\.\d{1,2})?$/;

export const phoneSchema = z
  .string({ error: 'Enter a mobile number' })
  .trim()
  .regex(PHONE_PATTERN, { error: 'Enter a 10-digit mobile number starting with 6 to 9' });

export const farmerCreateSchema = z.object({
  fullName: z
    .string({ error: 'Enter the farmer’s name' })
    .trim()
    .min(1, { error: 'Enter the farmer’s name' })
    .max(100, { error: 'Keep the name under 100 characters' }),
  phone: phoneSchema,
  villageId: idSchema,
  farmerGroupId: idSchema.nullable().optional(),
  preferredLanguage: z.enum(LANGUAGE_CODES).default('hi'),
});

/**
 * The office corrects a farmer's name, phone, village or language. Only what is sent changes. A farmer who has a login
 * keeps it: the login's name and phone follow, and a changed phone ends their open sessions.
 */
export const farmerUpdateSchema = z
  .object({
    fullName: farmerCreateSchema.shape.fullName.optional(),
    phone: phoneSchema.optional(),
    villageId: idSchema.optional(),
    preferredLanguage: z.enum(LANGUAGE_CODES).optional(),
  })
  .refine((changes) => Object.values(changes).some((value) => value !== undefined), {
    error: 'Change at least one detail',
  });

export const fieldCreateSchema = z
  .object({
    villageId: idSchema,
    label: z
      .string({ error: 'Give the field a name, e.g. “Near the canal”' })
      .trim()
      .min(1, { error: 'Give the field a name, e.g. “Near the canal”' })
      .max(60, { error: 'Keep the field name under 60 characters' }),
    // Kept as a decimal string so no precision is lost on the way to numeric(8,2).
    // Only a real number is turned into text; arrays, booleans and objects stay as they
    // are and fail the string check.
    enteredArea: z.preprocess(
      (value) => (typeof value === 'number' ? String(value) : value),
      z
        .string({ error: 'Enter the field size' })
        .trim()
        .regex(AREA_PATTERN, { error: 'Enter the size as a number with up to 2 decimals' })
        .refine((area) => Number(area) > 0, { error: 'The size must be more than 0' })
        .refine((area) => Number(area) <= MAX_ENTERED_AREA, { error: 'The size is too large' }),
    ),
    enteredUnit: z.enum(AREA_UNITS, { error: 'Choose acre or bigha' }),
  })
  // Acres can be checked here; bigha is checked by the service after conversion,
  // because the factor depends on the district.
  .refine((field) => field.enteredUnit !== 'acre' || Number(field.enteredArea) <= MAX_FIELD_ACRES, {
    error: `A field can be at most ${MAX_FIELD_ACRES} acres`,
    path: ['enteredArea'],
  });

// Search (q) matches name, phone and village. Sorting is whitelisted; the API adds id as a tie-breaker.
export const FARMER_SORTS = ['name', 'newest'] as const;

export const farmerListQuerySchema = listQuerySchema.extend({
  villageId: idSchema.optional(),
  /** Only farmers who signed up and wait for the office to check their number. */
  login: z.literal('waiting', { error: 'Show all farmers or the ones waiting for a login' }).optional(),
  sort: z.enum(FARMER_SORTS, { error: 'Sort by name or newest' }).default('name'),
});

// A village staff find on OpenStreetMap. The map search starts from two letters, like every search here.
export const VILLAGE_LOOKUP_MIN_LENGTH = 2;
export const villageLookupQuerySchema = z.object({
  q: z
    .string({ error: 'Type part of the village name' })
    .trim()
    .min(VILLAGE_LOOKUP_MIN_LENGTH, { error: 'Type at least 2 letters' })
    .max(60, { error: 'Keep the search under 60 characters' }),
});

// India's rough bounding box: a saved village must lie inside it, so a typo can't put one at sea.
export const INDIA_BOUNDS = { minLatitude: 6, maxLatitude: 37.5, minLongitude: 68, maxLongitude: 97.5 };

export const villageCreateSchema = z.object({
  name: z
    .string({ error: 'Choose a village from the list' })
    .trim()
    .min(1, { error: 'Choose a village from the list' })
    .max(100, { error: 'Keep the village name under 100 characters' }),
  districtId: idSchema,
  latitude: z
    .number({ error: 'Choose a village from the list' })
    .min(INDIA_BOUNDS.minLatitude, { error: 'The village must be in India' })
    .max(INDIA_BOUNDS.maxLatitude, { error: 'The village must be in India' }),
  longitude: z
    .number({ error: 'Choose a village from the list' })
    .min(INDIA_BOUNDS.minLongitude, { error: 'The village must be in India' })
    .max(INDIA_BOUNDS.maxLongitude, { error: 'The village must be in India' }),
});

export type FarmerCreateInput = z.infer<typeof farmerCreateSchema>;
export type FarmerUpdateInput = z.infer<typeof farmerUpdateSchema>;
export type FieldCreateInput = z.infer<typeof fieldCreateSchema>;
export type FarmerListQuery = z.infer<typeof farmerListQuerySchema>;
export type VillageLookupQuery = z.infer<typeof villageLookupQuerySchema>;
export type VillageCreateInput = z.infer<typeof villageCreateSchema>;

// What the API returns, so the web's types match the server. Money is a decimal string and area is acres.
export interface FarmerListItem {
  id: number;
  fullName: string;
  phone: string;
  villageId: number;
  villageName: string;
  villageNameHi: string | null;
}

/** A village for the pickers on the farmer and field forms. */
export interface VillageItem {
  id: number;
  name: string;
  nameHi: string | null;
  districtName: string;
}

/**
 * A place found on OpenStreetMap for the village picker. districtId is set when the place lies in one of our
 * districts; only those can be saved, because a field's bigha size comes from its district.
 */
export interface PlaceSuggestion {
  key: string;
  name: string;
  districtId: number | null;
  districtName: string | null;
  stateName: string | null;
  latitude: number;
  longitude: number;
}

/** available is false when the map search is switched off or did not answer; our own villages still work. */
export interface PlaceLookupResult {
  available: boolean;
  items: PlaceSuggestion[];
}

export interface FieldItem {
  id: number;
  villageId: number;
  label: string;
  areaAcres: string;
  enteredArea: string;
  enteredUnit: AreaUnit;
}

export interface FarmerProfile extends FarmerListItem {
  preferredLanguage: LanguageCode;
  groupName: string | null;
  createdAt: string;
  fieldCount: number;
  khata: { totalBilled: string; totalPaid: string; balanceDue: string; oldestDueOn: string | null };
  bookings: { total: number; recent: FarmerBookingItem[] };
  toolsOut: FarmerToolOut[];
}

export interface FarmerBookingItem {
  id: number;
  serviceName: string;
  status: string;
  preferredDate: string;
  /** Null for a take-home tool booking, which has no field (booking.field_id is optional in the schema). */
  fieldLabel: string | null;
  /** When the work starts (after the drive) and for how long; null while the booking waits for a slot. */
  slot: { startsAt: string; hours: number } | null;
  /** 0 for a normal place in the queue, 1 to 9 when the office moved the farmer up. */
  priority: number;
  crop: string | null;
  estimatedQuantity: string;
}

export interface FarmerToolOut {
  checkoutId: number;
  toolCode: string;
  checkedOutAt: string;
  dueBackAt: string | null;
}
