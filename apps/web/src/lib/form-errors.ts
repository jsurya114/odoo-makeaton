// Shows the field messages the API sends back (the same shared rules, checked again on the server) beside the fields.
import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import type { z } from 'zod';
import { ApiError } from './api-client';

/**
 * Checks what will be sent with the shared rules, for a form whose fields differ from the request (a typed India time
 * becomes a moment). Each message goes beside the field with the same name. Returns undefined when something is wrong.
 */
export function checkInput<Values extends FieldValues, Schema extends z.ZodType>(
  schema: Schema,
  input: unknown,
  setError: UseFormSetError<Values>,
): z.output<Schema> | undefined {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  for (const { path, message } of result.error.issues)
    setError(String(path.at(-1)) as Path<Values>, { type: 'validate', message });
  return undefined;
}

/**
 * Puts each API field message beside its field and returns true when at least one field was found.
 * When it returns false, show `error.message` (or a general message) in the form instead.
 */
export function showServerErrors<Values extends FieldValues>(
  setError: UseFormSetError<Values>,
  error: unknown,
  fieldNames: readonly Path<Values>[],
): boolean {
  if (!(error instanceof ApiError)) return false;
  let found = false;
  for (const name of fieldNames) {
    const message = error.fields[name];
    if (message) {
      setError(name, { type: 'server', message });
      found = true;
    }
  }
  return found;
}
