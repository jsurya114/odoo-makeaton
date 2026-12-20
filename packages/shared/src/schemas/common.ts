// Rules every module needs: a record id from a form, a query string or a URL.

import { z } from 'zod';

const ID_TEXT_PATTERN = /^\d+$/;
const CHOOSE_FROM_LIST = 'Choose a value from the list';

// Forms and query strings send ids as text, so only digit-only text becomes a number.
// Booleans, arrays, objects and text such as "1e2" are left as they are for z.number()
// to refuse, so malformed input can never turn into a real record id.
export const idSchema = z.preprocess(
  (value) => (typeof value === 'string' && ID_TEXT_PATTERN.test(value.trim()) ? Number(value.trim()) : value),
  z
    .number({ error: CHOOSE_FROM_LIST })
    .int({ error: CHOOSE_FROM_LIST })
    .positive({ error: CHOOSE_FROM_LIST }),
);

const MONEY_PATTERN = /^\d{1,10}(\.\d{1,2})?$/;
const MAX_MONEY = 99_999_999.99;

/**
 * An amount of rupees above zero, kept as a decimal string so no precision is lost on the way to
 * numeric(12,2). A real number is turned into text; arrays, booleans and objects fail the string check.
 */
export const positiveMoneySchema = z.preprocess(
  (value) => (typeof value === 'number' ? String(value) : value),
  z
    .string({ error: 'Enter the amount in rupees' })
    .trim()
    .regex(MONEY_PATTERN, { error: 'Enter the amount as a number with up to 2 decimals' })
    .refine((amount) => Number(amount) > 0, { error: 'The amount must be more than 0' })
    .refine((amount) => Number(amount) <= MAX_MONEY, { error: 'The amount is too large' }),
);

/** A moment that must not be in the future by more than a phone's clock can drift, and not older than a week. */
export const MAX_FUTURE_MINUTES = 5;
export const MAX_AGE_DAYS = 7;

/** For routes shaped /something/:id. */
export const idParamSchema = z.object({ id: idSchema });

/** For routes shaped /something/:id/photos/:photoId. */
export const photoParamsSchema = z.object({ id: idSchema, photoId: idSchema });

export type IdParam = z.infer<typeof idParamSchema>;
export type PhotoParams = z.infer<typeof photoParamsSchema>;
