// Checks a time sent by a client. A phone's clock can run a little ahead, so a few minutes into the future is
// allowed; anything further, or more than a week old, is a mistake rather than a late arrival.

import { MAX_AGE_DAYS, MAX_FUTURE_MINUTES } from '@dharti/shared';
import { HttpError } from './http-error.ts';

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

interface MomentOptions {
  /** The request field the message belongs to. */
  field: string;
  /** The error code, for example BAD_CALL_TIME. */
  code: string;
  /** What the time is of, for the message: "call" gives "The call time is in the future". */
  subject: string;
}

/** Returns the time the client gave, or `now` when it gave none. */
export function resolveMoment(
  value: string | undefined,
  now: Date,
  { field, code, subject }: MomentOptions,
): Date {
  if (value === undefined) return now;
  const time = new Date(value);
  const refuse = (message: string): never => {
    throw new HttpError(400, message, { [field]: message }, code);
  };
  if (time.getTime() > now.getTime() + MAX_FUTURE_MINUTES * MINUTE_MS)
    refuse(`The ${subject} time is in the future`);
  if (time.getTime() < now.getTime() - MAX_AGE_DAYS * DAY_MS)
    refuse(`The ${subject} time is more than ${MAX_AGE_DAYS} days ago`);
  return time;
}
