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

/** For routes shaped /something/:id. */
export const idParamSchema = z.object({ id: idSchema });

export type IdParam = z.infer<typeof idParamSchema>;
