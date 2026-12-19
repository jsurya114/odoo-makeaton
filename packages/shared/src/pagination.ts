// Shared list query validation and page responses. This keeps every list
// bounded and gives API handlers and web clients the same contract.
import { z } from 'zod';

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;
export const MAX_CALENDAR_WINDOW_DAYS = 7;

const MAX_PAGE = 1_000_000;
const MILLISECONDS_PER_DAY = 86_400_000;

function parseIntegerParameter(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return /^\d+$/.test(trimmed) ? Number(trimmed) : value;
}

const pageNumberSchema = z.preprocess(
  parseIntegerParameter,
  z.number().int().min(1).max(MAX_PAGE),
);

const pageSizeSchema = z.preprocess(
  parseIntegerParameter,
  z.number().int().min(1).max(MAX_PAGE_SIZE),
);

// Extend this schema per route for whitelisted filters and sorting.
export const listQuerySchema = z.object({
  page: pageNumberSchema.default(1),
  pageSize: pageSizeSchema.default(DEFAULT_PAGE_SIZE),
  q: z.string().trim().min(2).max(100).optional(),
});

export const cursorQuerySchema = z.object({
  limit: pageSizeSchema.default(DEFAULT_PAGE_SIZE),
  cursor: z.string().min(1).max(1024).optional(),
});

const calendarDateSchema = z.iso.date();

export const dateWindowQuerySchema = z
  .object({
    from: calendarDateSchema,
    to: calendarDateSchema,
  })
  .refine(({ from, to }) => from <= to, {
    path: ['to'],
    message: 'End date must be on or after the start date',
  })
  .refine(
    ({ from, to }) =>
      (Date.parse(to) - Date.parse(from)) / MILLISECONDS_PER_DAY <
      MAX_CALENDAR_WINDOW_DAYS,
    {
      path: ['to'],
      message: 'Choose a date window of at most 7 days',
    },
  );

export type ListQuery = z.infer<typeof listQuerySchema>;
export type CursorQuery = z.infer<typeof cursorQuerySchema>;
export type DateWindowQuery = z.infer<typeof dateWindowQuerySchema>;

export interface PageResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  pages: number;
}

export interface CursorPageResult<T> {
  items: T[];
  nextCursor: string | null;
}

type PageParameters = Pick<ListQuery, 'page' | 'pageSize'>;

/** Convert a validated one-based page into a zero-based database offset. */
export function getOffset({ page, pageSize }: PageParameters): number {
  return (page - 1) * pageSize;
}

/** Create an offset response from a page of items and its matching count. */
export function createPageResult<T>(
  items: T[],
  total: number,
  { page, pageSize }: PageParameters,
): PageResult<T> {
  return {
    items,
    total,
    page,
    pageSize,
    pages: Math.ceil(total / pageSize),
  };
}
