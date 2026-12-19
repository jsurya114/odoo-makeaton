// Input rules for farmers and their fields, used by the API's validate() and
// by the web forms, so both show the same messages.

import { z } from 'zod';
import { AREA_UNITS, LANGUAGE_CODES } from '../enums.ts';

export const PHONE_PATTERN = /^[6-9]\d{9}$/;
export const MAX_FIELD_ACRES = 500;
const MAX_ENTERED_AREA = 999_999.99;
const AREA_PATTERN = /^\d{1,6}(\.\d{1,2})?$/;

const idSchema = z.coerce
  .number({ error: 'Choose a value from the list' })
  .int({ error: 'Choose a value from the list' })
  .positive({ error: 'Choose a value from the list' });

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

export const fieldCreateSchema = z
  .object({
    villageId: idSchema,
    label: z
      .string({ error: 'Give the field a name, e.g. “Near the canal”' })
      .trim()
      .min(1, { error: 'Give the field a name, e.g. “Near the canal”' })
      .max(60, { error: 'Keep the field name under 60 characters' }),
    // Kept as a decimal string so no precision is lost on the way to numeric(8,2).
    enteredArea: z.coerce
      .string({ error: 'Enter the field size' })
      .trim()
      .regex(AREA_PATTERN, { error: 'Enter the size as a number with up to 2 decimals' })
      .refine((area) => Number(area) > 0, { error: 'The size must be more than 0' })
      .refine((area) => Number(area) <= MAX_ENTERED_AREA, { error: 'The size is too large' }),
    enteredUnit: z.enum(AREA_UNITS, { error: 'Choose acre or bigha' }),
  })
  // Acres can be checked here; bigha is checked by the service after conversion,
  // because the factor depends on the district.
  .refine(
    (field) => field.enteredUnit !== 'acre' || Number(field.enteredArea) <= MAX_FIELD_ACRES,
    { error: `A field can be at most ${MAX_FIELD_ACRES} acres`, path: ['enteredArea'] },
  );

export type FarmerCreateInput = z.infer<typeof farmerCreateSchema>;
export type FieldCreateInput = z.infer<typeof fieldCreateSchema>;
