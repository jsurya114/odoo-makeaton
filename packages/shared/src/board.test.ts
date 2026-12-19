import { describe, expect, it } from 'vitest';
import { blockPosition, formatIstTime, minutesInIst, todayInIst } from './board.ts';

describe('booking board helpers', () => {
  it('reads times in Indian Standard Time whatever the viewer time zone is', () => {
    expect(minutesInIst('2026-06-24T00:30:00.000Z')).toBe(6 * 60);
    expect(formatIstTime('2026-06-24T00:30:00.000Z')).toBe('6:00 am');
    expect(formatIstTime('2026-06-24T09:00:00.000Z')).toBe('2:30 pm');
  });

  it('places a block as a share of the 6am to 8pm working day', () => {
    const block = blockPosition('2026-06-24T00:30:00.000Z', '2026-06-24T03:30:00.000Z');
    expect(block?.left).toBe(0);
    expect(block?.width).toBeCloseTo((3 / 14) * 100);
  });

  it('clips a block that starts before the day and drops one that is outside it', () => {
    expect(blockPosition('2026-06-23T21:30:00.000Z', '2026-06-24T01:30:00.000Z')?.left).toBe(0);
    expect(blockPosition('2026-06-24T17:00:00.000Z', '2026-06-24T18:00:00.000Z')).toBeNull();
  });

  it('finds the calendar day in India, not in UTC', () => {
    expect(todayInIst(new Date('2026-06-24T20:00:00.000Z'))).toBe('2026-06-25');
  });
});
