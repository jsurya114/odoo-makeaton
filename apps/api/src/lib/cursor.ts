// Keyset (cursor) paging for lists that keep growing while you read them (standards section 7).
// The cursor is opaque to clients: the sort timestamp and id of the last row sent. The timestamp is kept as
// the database's own text, with microseconds, because a JavaScript Date would round it and make a page
// skip or repeat rows that share a millisecond.

import type { CursorPageResult } from '@dharti/shared';
import { HttpError } from './http-error.ts';

export interface CursorPosition {
  /** The database's text for the sort timestamp, for example "2026-12-19 17:12:34.359614+05:30". */
  at: string;
  id: number;
}

export function encodeCursor(position: CursorPosition): string {
  return Buffer.from(JSON.stringify([position.at, position.id])).toString('base64url');
}

/** Returns undefined for no cursor, and refuses one that this server did not make. */
export function decodeCursor(cursor: string | undefined): CursorPosition | undefined {
  if (cursor === undefined) return undefined;
  try {
    const [at, id] = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as unknown[];
    // A cursor is only ever compared in SQL as a timestamp and a number, never put in the text of a query.
    if (typeof at === 'string' && at.length <= 40 && typeof id === 'number' && Number.isSafeInteger(id))
      return { at, id };
  } catch {
    // Falls through to the same refusal as any other bad cursor.
  }
  throw new HttpError(
    400,
    'That page marker is not valid. Reload the list',
    { cursor: 'That page marker is not valid' },
    'BAD_CURSOR',
  );
}

/**
 * Turns the rows of a query that asked for limit + 1 rows into a page. The extra row only proves there is
 * a next page; it is not sent.
 */
export function toCursorPage<T>(
  rows: T[],
  limit: number,
  positionOf: (row: T) => CursorPosition,
): CursorPageResult<T> {
  if (rows.length <= limit) return { items: rows, nextCursor: null };
  const items = rows.slice(0, limit);
  return { items, nextCursor: encodeCursor(positionOf(items[items.length - 1]!)) };
}
