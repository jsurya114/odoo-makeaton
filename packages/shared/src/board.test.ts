import { describe, expect, it } from 'vitest';
import { blockPosition, formatIstTime, minutesInIst, todayInIst } from './board.ts';

describe('booking board helpers', () => {
  it('reads times in Indian Standard Time whatever the viewer time zone is', () => {
    expect(minutesInIst('2026-06-24T00:30:00.000Z')).toBe(6 * 60);
    expect(formatIstTime('2026-06-24T00:30:00.000Z')).toBe('6:00 am');
    expect(formatIstTime('2026-06-24T09:00:00.000Z')).toBe('2:30 pm');
  });

  it('places a block as a share of the 6am to 8pm working day', () => {
    const block = blockPosition('2026-06-24T00:30:00.000Z', '2026-06-24T03:30:00.000Z', '2026-06-24');
    expect(block?.left).toBe(0);
    expect(block?.width).toBeCloseTo((3 / 14) * 100);
    const afternoon = blockPosition('2026-06-24T06:30:00.000Z', '2026-06-24T08:30:00.000Z', '2026-06-24');
    expect(afternoon?.left).toBeCloseTo((6 / 14) * 100);
  });

  it('clips a block that starts before the day and drops one that is outside it', () => {
    expect(blockPosition('2026-06-23T21:30:00.000Z', '2026-06-24T01:30:00.000Z', '2026-06-24')?.left).toBe(0);
    expect(blockPosition('2026-06-24T17:00:00.000Z', '2026-06-24T18:00:00.000Z', '2026-06-24')).toBeNull();
  });

  it('draws a block that began the day before from the start of the day, not from its own clock time', () => {
    // A breakdown reported at 6pm on the 23rd (IST) that runs until 10am on the 24th.
    const block = blockPosition('2026-06-23T12:30:00.000Z', '2026-06-24T04:30:00.000Z', '2026-06-24');
    expect(block?.left).toBe(0);
    expect(block?.width).toBeCloseTo((4 / 14) * 100);
    // On the 23rd the same block runs from 6pm to the end of the working day.
    const before = blockPosition('2026-06-23T12:30:00.000Z', '2026-06-24T04:30:00.000Z', '2026-06-23');
    expect(before?.left).toBeCloseTo((12 / 14) * 100);
    expect(before?.width).toBeCloseTo((2 / 14) * 100);
  });

  it('clips a block that runs past the end of the day', () => {
    const block = blockPosition('2026-06-24T12:00:00.000Z', '2026-06-25T06:00:00.000Z', '2026-06-24');
    expect(block?.left).toBeCloseTo((11.5 / 14) * 100);
    expect((block?.left ?? 0) + (block?.width ?? 0)).toBeCloseTo(100);
  });

  it('finds the calendar day in India, not in UTC', () => {
    expect(todayInIst(new Date('2026-06-24T20:00:00.000Z'))).toBe('2026-06-25');
  });
});
