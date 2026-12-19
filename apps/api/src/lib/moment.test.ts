// Proves a client's time is accepted when it could be true and refused, with a message on its field, when not.

import { describe, expect, it } from 'vitest';
import { resolveMoment } from './moment.ts';

const NOW = new Date('2026-12-19T10:00:00.000Z');
const options = { field: 'startedAt', code: 'BAD_START_TIME', subject: 'start' };

describe('resolveMoment', () => {
  it('means now when no time is given', () => {
    expect(resolveMoment(undefined, NOW, options)).toBe(NOW);
  });

  it('keeps a time that is earlier today', () => {
    expect(resolveMoment('2026-12-19T06:30:00+05:30', NOW, options)).toEqual(
      new Date('2026-12-19T01:00:00.000Z'),
    );
  });

  it('allows a phone clock a few minutes ahead', () => {
    expect(() => resolveMoment('2026-12-19T10:04:00.000Z', NOW, options)).not.toThrow();
  });

  it('refuses a time in the future, on its field', () => {
    expect(() => resolveMoment('2026-12-19T10:06:00.000Z', NOW, options)).toThrowError(
      expect.objectContaining({
        status: 400,
        code: 'BAD_START_TIME',
        fields: { startedAt: 'The start time is in the future' },
      }),
    );
  });

  it('refuses a time more than a week old', () => {
    expect(() => resolveMoment('2026-12-11T10:00:00.000Z', NOW, options)).toThrowError(
      'The start time is more than 7 days ago',
    );
  });
});
