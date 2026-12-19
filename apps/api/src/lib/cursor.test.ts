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
    [
      'text in place of a timestamp',
      Buffer.from(JSON.stringify(['not-a-timestamp', 1])).toString('base64url'),
    ],
    [
      'a month that does not exist',
      Buffer.from(JSON.stringify(['2026-13-01 10:00:00+05:30', 1])).toString('base64url'),
    ],
    ['February 30', Buffer.from(JSON.stringify(['2026-02-30 10:00:00+05:30', 1])).toString('base64url')],
    ['a zero id', Buffer.from(JSON.stringify(['2026-12-19 10:00:00+05:30', 0])).toString('base64url')],
    ['a negative id', Buffer.from(JSON.stringify(['2026-12-19 10:00:00+05:30', -4])).toString('base64url')],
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

describe('decodeCursor with real database timestamps', () => {
  it.each(['2026-12-19 17:12:34.359614+05:30', '2026-12-19 11:42:34+00', '2026-02-28 00:00:00.5+05:30'])(
    'accepts %s',
    (at) => {
      expect(decodeCursor(encodeCursor({ at, id: 7 }))).toEqual({ at, id: 7 });
    },
  );
});
