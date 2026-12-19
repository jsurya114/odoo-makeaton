// Proves travel time is zero for the same place or no previous job, grows with distance, and is rounded up.

import { describe, expect, it } from 'vitest';
import { distanceKm, MAX_TRAVEL_MINUTES, travelMinutes } from './travel.ts';

const indore = { latitude: 22.7196, longitude: 75.8577 };
const dewas = { latitude: 22.9676, longitude: 76.0534 };

describe('travel', () => {
  it('is about 35 km between Indore and Dewas', () => {
    expect(distanceKm(indore, dewas)).toBeGreaterThan(30);
    expect(distanceKm(indore, dewas)).toBeLessThan(40);
  });

  it('is zero with no previous job or the same place', () => {
    expect(travelMinutes(null, indore)).toBe(0);
    expect(travelMinutes(indore, indore)).toBe(0);
  });

  it('rounds up to 5 minutes and stays within the schedule limit', () => {
    const minutes = travelMinutes(indore, dewas);
    expect(minutes % 5).toBe(0);
    expect(minutes).toBeGreaterThanOrEqual(65);
    expect(travelMinutes({ latitude: 0, longitude: 0 }, { latitude: 60, longitude: 100 })).toBe(
      MAX_TRAVEL_MINUTES,
    );
  });
});
