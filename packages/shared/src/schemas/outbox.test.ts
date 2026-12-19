// Tests for the outbox list query shared by the API and the outbox screen.

import { describe, expect, it } from 'vitest';
import { outboxListQuerySchema } from './outbox.ts';

describe('outboxListQuerySchema', () => {
  it('shows the queued messages, 20 at a time, unless asked otherwise', () => {
    expect(outboxListQuerySchema.parse({})).toEqual({ limit: 20, status: 'queued' });
  });

  it('reads a status and a limit sent as text', () => {
    expect(outboxListQuerySchema.parse({ status: 'sent', limit: '50' })).toEqual({
      limit: 50,
      status: 'sent',
    });
  });

  it.each([{ status: 'deleted' }, { limit: '101' }, { limit: '0' }])('refuses %o', (query) => {
    expect(outboxListQuerySchema.safeParse(query).success).toBe(false);
  });
});
