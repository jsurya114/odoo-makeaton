// Tests for the request input rules shared by the API and the inbox screen.

import { describe, expect, it } from 'vitest';
import { callBackSchema, missedCallSchema, requestCreateSchema, requestListQuerySchema } from './requests.ts';

describe('missedCallSchema', () => {
  it('takes a phone number alone, meaning the call is happening now', () => {
    expect(missedCallSchema.parse({ phone: ' 9811111111 ' })).toEqual({ phone: '9811111111' });
  });

  it('keeps the time the call came in', () => {
    expect(
      missedCallSchema.parse({ phone: '9811111111', calledAt: '2026-12-19T06:30:00+05:30' }).calledAt,
    ).toBe('2026-12-19T06:30:00+05:30');
  });

  it.each([
    ['a phone that is not an Indian mobile number', { phone: '12345' }],
    ['a time without a zone', { phone: '9811111111', calledAt: '2026-12-19T06:30:00' }],
    ['a time that is not a time', { phone: '9811111111', calledAt: 'morning' }],
  ])('refuses %s', (_name, input) => {
    expect(missedCallSchema.safeParse(input).success).toBe(false);
  });
});

describe('requestCreateSchema', () => {
  const call = { channel: 'walk_in', callerPhone: '9811111111' };

  it('accepts a walk-in with no note', () => {
    expect(requestCreateSchema.parse(call)).toEqual(call);
  });

  it.each(['missed_call', 'group', 'system_followup'])(
    'does not let staff type in a %s request',
    (channel) => {
      expect(requestCreateSchema.safeParse({ ...call, channel }).success).toBe(false);
    },
  );

  it('refuses a very long note', () => {
    expect(requestCreateSchema.safeParse({ ...call, note: 'x'.repeat(501) }).success).toBe(false);
  });
});

describe('requestListQuerySchema', () => {
  it('shows new requests first', () => {
    expect(requestListQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20, status: 'new' });
  });

  it('refuses a status that is not on the list', () => {
    expect(requestListQuerySchema.safeParse({ status: 'lost' }).success).toBe(false);
  });
});

describe('callBackSchema', () => {
  it('accepts a known caller with nothing to add', () => {
    expect(callBackSchema.parse({})).toEqual({});
  });

  it('accepts a new caller with a name and a village', () => {
    expect(callBackSchema.parse({ fullName: ' Ramesh Patel ', villageId: '4' })).toEqual({
      fullName: 'Ramesh Patel',
      villageId: 4,
    });
  });

  it.each([{ fullName: 'Ramesh Patel' }, { villageId: 4 }])('refuses %o: both or neither', (input) => {
    const result = callBackSchema.safeParse(input);
    expect(result.success).toBe(false);
  });
});
