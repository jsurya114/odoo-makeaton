// Readings typed before a type is picked must survive picking an engine type, and go when an implement is picked.
import { describe, expect, it } from 'vitest';
import type { MachineTypeItem } from '@dharti/shared';
import { clearsEngineReadings } from './machine-type';

const tractor: MachineTypeItem = {
  id: 1,
  code: 'tractor',
  name: 'Tractor',
  hasEngine: true,
  serviceIntervalHours: 250,
};
const rotavator: MachineTypeItem = {
  id: 2,
  code: 'rotavator',
  name: 'Rotavator',
  hasEngine: false,
  serviceIntervalHours: null,
};

describe('clearsEngineReadings', () => {
  it('keeps readings typed first when an engine type is picked', () => {
    expect(clearsEngineReadings(tractor)).toBe(false);
  });

  it('clears them when an implement is picked', () => {
    expect(clearsEngineReadings(rotavator)).toBe(true);
  });

  it('keeps them when the type goes back to none', () => {
    expect(clearsEngineReadings(undefined)).toBe(false);
  });
});
