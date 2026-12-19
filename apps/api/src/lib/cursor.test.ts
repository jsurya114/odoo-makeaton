// Proves cursors survive a round trip, refuse forgeries, and only report a next page when there is one.

import { describe, expect, it } from 'vitest';
import { decodeCursor, encodeCursor, toCursorPage } from './cursor.ts';

const position = { at: '2026-12-19 17:12:34.359614+05:30', id: 42 };

describe('cursors', () => {
  it('survive a round trip with their microseconds', () => {
    expect(decodeCursor(encodeCursor(position))).toEqual(position);
  });

  it('mean the first page when absent', () => {
    expect(decodeCursor(undefined)).toBeUndefined();
  });

  it.each([
    ['text that is not a cursor', 'hello'],
    ['JSON of the wrong shape', Buffer.from('{"a":1}').toString('base64url')],
    [
      'an id that is text',
      Buffer.from(JSON.stringify(['2026-12-19', '42; DROP TABLE farmer'])).toString('base64url'),
    ],
    ['a timestamp that is too long', Buffer.from(JSON.stringify(['x'.repeat(41), 1])).toString('base64url')],
  ])('refuse %s with a 400', (_name, cursor) => {
    expect(() => decodeCursor(cursor)).toThrowError(
      expect.objectContaining({ status: 400, code: 'BAD_CURSOR' }),
    );
  });
});

describe('toCursorPage', () => {
  const rows = [1, 2, 3].map((id) => ({ id, at: `2026-12-19 10:00:0${id}+05:30` }));
  const positionOf = (row: { id: number; at: string }) => ({ at: row.at, id: row.id });

  it('has no next page when the rows fit', () => {
    expect(toCursorPage(rows, 3, positionOf)).toEqual({ items: rows, nextCursor: null });
  });

  it('drops the extra row and points at the last row sent', () => {
    const page = toCursorPage(rows, 2, positionOf);
    expect(page.items).toEqual(rows.slice(0, 2));
    expect(decodeCursor(page.nextCursor ?? undefined)).toEqual(positionOf(rows[1]!));
  });
});
