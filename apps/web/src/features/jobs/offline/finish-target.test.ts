// Proves a started job can be finished from the saved day alone, without its card ever having been read.
import { describe, expect, it } from 'vitest';
import { finishTarget } from './finish-target';

describe('finishTarget', () => {
  it('uses the saved day when the card was never opened (no signal)', () => {
    expect(finishTarget({ jobCardId: 41, hourMeterStart: '1200.0' }, undefined)).toEqual({
      cardId: 41,
      hourMeterStart: '1200.0',
    });
  });

  it('prefers the card read from the server when there is one', () => {
    expect(
      finishTarget({ jobCardId: 41, hourMeterStart: '1200.0' }, { id: 41, hourMeterStart: '1200.5' }),
    ).toEqual({ cardId: 41, hourMeterStart: '1200.5' });
  });

  it('has nothing to finish for a job that has not started', () => {
    expect(finishTarget({ jobCardId: null, hourMeterStart: null }, undefined)).toBeNull();
  });

  it('has nothing to finish when a day saved by an older app has no start reading', () => {
    expect(finishTarget({ jobCardId: 41, hourMeterStart: null }, undefined)).toBeNull();
  });
});
