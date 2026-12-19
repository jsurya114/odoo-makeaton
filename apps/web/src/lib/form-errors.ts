// Shows the field messages the API sends back (the same shared rules, checked again on the server) beside the fields.
import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import { ApiError } from './api-client';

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
