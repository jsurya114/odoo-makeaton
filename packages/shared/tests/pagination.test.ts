// Contract tests for list queries shared by the browser and API.
import { describe, expect, it } from 'vitest';
import {
  createPageResult,
  cursorQuerySchema,
  dateWindowQuerySchema,
  getOffset,
  listQuerySchema,
} from '../src/pagination.js';

describe('listQuerySchema', () => {
  it('supplies the standard first page and page size', () => {
    expect(listQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20 });
  });

  it('accepts numeric HTTP query strings and trims search text', () => {
    expect(
      listQuerySchema.parse({ page: '2', pageSize: '50', q: ' Ramesh ' }),
    ).toEqual({ page: 2, pageSize: 50, q: 'Ramesh' });
  });

  it.each([
    { page: '0' },
    { page: '1.5' },
    { page: ['1', '2'] },
    { pageSize: '101' },
    { pageSize: '' },
    { q: 'x' },
  ])('rejects an invalid query: %j', (query) => {
    expect(listQuerySchema.safeParse(query).success).toBe(false);
  });
});

describe('cursorQuerySchema', () => {
  it('applies the default limit and accepts an opaque cursor', () => {
    expect(cursorQuerySchema.parse({ cursor: 'opaque-token' })).toEqual({
      limit: 20,
      cursor: 'opaque-token',
    });
  });

  it('caps the limit at one hundred', () => {
    expect(cursorQuerySchema.safeParse({ limit: '101' }).success).toBe(false);
  });
});

describe('dateWindowQuerySchema', () => {
  it('accepts seven inclusive calendar days', () => {
    expect(
      dateWindowQuerySchema.safeParse({
        from: '2026-12-19',
        to: '2026-12-25',
      }).success,
    ).toBe(true);
  });

  it.each([
    { from: '2026-12-19', to: '2026-12-26' },
    { from: '2026-12-19', to: '2026-12-18' },
    { from: '2026-02-30', to: '2026-03-01' },
  ])('rejects an invalid date window: %j', (query) => {
    expect(dateWindowQuerySchema.safeParse(query).success).toBe(false);
  });
});

describe('offset responses', () => {
  it('computes the offset and matches the shared response shape', () => {
    const query = listQuerySchema.parse({ page: '3', pageSize: '20' });
    expect(getOffset(query)).toBe(40);
    expect(createPageResult(['farmer'], 41, query)).toEqual({
      items: ['farmer'],
      total: 41,
      page: 3,
      pageSize: 20,
      pages: 3,
    });
  });

  it('reports no pages for an empty list', () => {
    expect(
      createPageResult([], 0, listQuerySchema.parse({})).pages,
    ).toBe(0);
  });
});
