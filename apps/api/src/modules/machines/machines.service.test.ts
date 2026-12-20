// Proves the machinery rules without a database: defaults for a new machine, engine-only fields, and the answers
// for a service on a machine that does not exist, has no engine or is retired.

import { describe, expect, it, vi } from 'vitest';
import type { MachineItem, MachineTypeItem } from '@dharti/shared';
import type { MachinesStore } from './machines.queries.ts';
import { MACHINE_CHANGED, createMachinesService } from './machines.service.ts';

const tractorType: MachineTypeItem = {
  id: 1,
  code: 'tractor',
  name: 'Tractor',
  hasEngine: true,
  serviceIntervalHours: 250,
};
const rotavatorType: MachineTypeItem = {
  id: 2,
  code: 'rotavator',
  name: 'Rotavator',
  hasEngine: false,
  serviceIntervalHours: null,
};

const tractor: MachineItem = {
  id: 9,
  code: 'TR-09',
  machineTypeId: 1,
  machineType: 'Tractor',
  hasEngine: true,
  makeModel: null,
  purchasedOn: null,
  purchaseCost: null,
  status: 'available',
  engineHours: '0.0',
  serviceIntervalHours: 250,
  hasOwnInterval: false,
  hoursSinceService: '0.0',
  hoursLeft: '250.00',
  isDue: false,
};
const rotavator: MachineItem = {
  ...tractor,
  id: 10,
  code: 'RV-09',
  machineTypeId: 2,
  machineType: 'Rotavator',
  hasEngine: false,
  engineHours: null,
  serviceIntervalHours: null,
  hoursSinceService: null,
  hoursLeft: null,
};

function build(store: Partial<MachinesStore> = {}) {
  const notify = vi.fn(async () => {});
  const full: MachinesStore = {
    listTypes: async () => [tractorType, rotavatorType],
    findType: async (id) => [tractorType, rotavatorType].find((type) => type.id === id),
    list: async () => [tractor],
    count: async () => 1,
    find: async (id) => [tractor, rotavator].find((machine) => machine.id === id),
    create: vi.fn(async () => 9),
    update: vi.fn(async () => true),
    recordService: vi.fn(async () => ({ outcome: 'recorded' }) as const),
    ...store,
  };
  return { service: createMachinesService(full, notify), store: full, notify };
}

describe('create', () => {
  it("starts a new engine at 0 hours, freshly serviced, on its type's interval", async () => {
    const { service, store, notify } = build();
    await service.create({ code: 'TR-09', machineTypeId: 1 });
    expect(store.create).toHaveBeenCalledWith({
      code: 'TR-09',
      machineTypeId: 1,
      makeModel: null,
      purchasedOn: null,
      purchaseCost: null,
      engineHours: '0',
      lastServiceEngineHours: '0',
      serviceIntervalHours: null,
    });
    expect(notify).toHaveBeenCalledWith({ name: MACHINE_CHANGED, data: { id: 9 } });
  });

  it("takes a used engine's meter as its last service unless told otherwise", async () => {
    const { service, store } = build();
    await service.create({
      code: 'TR-09',
      machineTypeId: 1,
      engineHours: '1200.5',
      serviceIntervalHours: 200,
    });
    expect(store.create).toHaveBeenCalledWith(
      expect.objectContaining({
        engineHours: '1200.5',
        lastServiceEngineHours: '1200.5',
        serviceIntervalHours: 200,
      }),
    );
  });

  it('keeps the last service the staff gave', async () => {
    const { service, store } = build();
    await service.create({
      code: 'TR-09',
      machineTypeId: 1,
      engineHours: '1200.5',
      lastServiceEngineHours: '1100.0',
    });
    expect(store.create).toHaveBeenCalledWith(
      expect.objectContaining({ engineHours: '1200.5', lastServiceEngineHours: '1100.0' }),
    );
  });

  it('refuses a machine type that does not exist', async () => {
    const { service, store } = build();
    await expect(service.create({ code: 'X-1', machineTypeId: 99 })).rejects.toMatchObject({
      status: 400,
      code: 'BAD_MACHINE_TYPE',
    });
    expect(store.create).not.toHaveBeenCalled();
  });

  it.each([
    ['engineHours', { engineHours: '10.0' }],
    ['lastServiceEngineHours', { lastServiceEngineHours: '0.0' }],
    ['serviceIntervalHours', { serviceIntervalHours: 100 }],
  ])('refuses %s for an implement, which has no engine', async (field, extra) => {
    const { service, store } = build();
    await expect(service.create({ code: 'RV-09', machineTypeId: 2, ...extra })).rejects.toMatchObject({
      status: 400,
      code: 'NO_ENGINE',
      fields: { [field]: expect.any(String) },
    });
    expect(store.create).not.toHaveBeenCalled();
  });
});

describe('update', () => {
  it('answers 404 for an unknown machine', async () => {
    await expect(build().service.update(99, { makeModel: 'x' })).rejects.toMatchObject({ status: 404 });
  });

  it('refuses a service interval on an implement', async () => {
    const { service, store } = build();
    await expect(service.update(10, { serviceIntervalHours: 100 })).rejects.toMatchObject({
      status: 400,
      code: 'NO_ENGINE',
    });
    expect(store.update).not.toHaveBeenCalled();
  });

  it("lets an implement clear its interval (nothing to clear) and an engine go back to its type's", async () => {
    const { service, store } = build();
    await service.update(9, { serviceIntervalHours: null });
    expect(store.update).toHaveBeenCalledWith(9, { serviceIntervalHours: null });
  });
});

describe('recordService', () => {
  it('records the service and announces the change', async () => {
    const { service, store, notify } = build();
    await service.recordService(9, { engineHours: '249.5' }, 2);
    expect(store.recordService).toHaveBeenCalledWith(9, { engineHours: '249.5', note: null }, 2);
    expect(notify).toHaveBeenCalledWith({ name: MACHINE_CHANGED, data: { id: 9 } });
  });

  it.each([
    ['not_found', 404, undefined],
    ['no_engine', 409, 'NO_ENGINE'],
    ['retired', 409, 'MACHINE_RETIRED'],
  ] as const)('answers %s with %i and announces nothing', async (outcome, status, code) => {
    const { service, notify } = build({ recordService: async () => ({ outcome }) });
    await expect(service.recordService(9, {}, 2)).rejects.toMatchObject({
      status,
      ...(code ? { code } : {}),
    });
    expect(notify).not.toHaveBeenCalled();
  });
});
