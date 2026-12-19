// Machinery rules: staff add the fleet and set how many engine hours pass between services, and record a service
// when it is done. Only an engine has a meter and a service interval; an implement (rotavator, seed drill,
// straw reaper) has neither.

import type {
  MachineCreateInput,
  MachineItem,
  MachineListQuery,
  MachineServiceInput,
  MachineTypeItem,
  MachineUpdateInput,
  PageResult,
} from '@dharti/shared';
import { createPageResult } from '@dharti/shared';
import { announce, type Notifier } from '../../lib/announce.ts';
import { HttpError } from '../../lib/http-error.ts';
import type { MachinesStore } from './machines.queries.ts';

export const MACHINE_CHANGED = 'machine.changed';

export interface MachinesService {
  listTypes(): Promise<MachineTypeItem[]>;
  list(query: MachineListQuery): Promise<PageResult<MachineItem>>;
  get(id: number): Promise<MachineItem>;
  create(input: MachineCreateInput): Promise<MachineItem>;
  update(id: number, input: MachineUpdateInput): Promise<MachineItem>;
  recordService(id: number, input: MachineServiceInput, reportedBy: number): Promise<MachineItem>;
}

const noEngine = (field: string, message: string) =>
  new HttpError(400, message, { [field]: message }, 'NO_ENGINE');

export function createMachinesService(store: MachinesStore, notify: Notifier): MachinesService {
  async function load(id: number): Promise<MachineItem> {
    const machine = await store.find(id);
    if (!machine) throw new HttpError(404, 'Machine not found');
    return machine;
  }

  // The change is saved; a failed announcement is logged, not returned.
  const announceChange = (id: number) => announce(notify, { name: MACHINE_CHANGED, data: { id } });

  return {
    listTypes: () => store.listTypes(),

    async list(query) {
      const [items, total] = await Promise.all([store.list(query), store.count(query)]);
      return createPageResult(items, total, query);
    },

    get: load,

    async create(input) {
      const type = await store.findType(input.machineTypeId);
      if (!type)
        throw new HttpError(
          400,
          'Choose a machine type from the list',
          { machineTypeId: 'Choose a machine type from the list' },
          'BAD_MACHINE_TYPE',
        );
      if (!type.hasEngine) {
        const given = [
          ['engineHours', input.engineHours],
          ['lastServiceEngineHours', input.lastServiceEngineHours],
          ['serviceIntervalHours', input.serviceIntervalHours],
        ].find(([, value]) => value !== undefined);
        if (given)
          throw noEngine(
            given[0] as string,
            `A ${type.name.toLowerCase()} has no engine, so no hour meter or service interval`,
          );
      }
      // A new machine starts freshly serviced unless the staff say when it was last serviced.
      const engineHours = input.engineHours ?? '0';
      const id = await store.create({
        code: input.code,
        machineTypeId: type.id,
        makeModel: input.makeModel ?? null,
        purchasedOn: input.purchasedOn ?? null,
        purchaseCost: input.purchaseCost ?? null,
        engineHours,
        lastServiceEngineHours: input.lastServiceEngineHours ?? engineHours,
        serviceIntervalHours: input.serviceIntervalHours ?? null,
      });
      await announceChange(id);
      return load(id);
    },

    async update(id, input) {
      const machine = await load(id);
      if (input.serviceIntervalHours != null && !machine.hasEngine)
        throw noEngine(
          'serviceIntervalHours',
          `A ${machine.machineType.toLowerCase()} has no engine, so no service interval`,
        );
      await store.update(id, input);
      await announceChange(id);
      return load(id);
    },

    async recordService(id, input, reportedBy) {
      const result = await store.recordService(
        id,
        { engineHours: input.engineHours ?? null, note: input.note ?? null },
        reportedBy,
      );
      if (result.outcome === 'not_found') throw new HttpError(404, 'Machine not found');
      if (result.outcome === 'no_engine')
        throw new HttpError(
          409,
          'This machine has no engine, so it has no service by hours',
          undefined,
          'NO_ENGINE',
        );
      if (result.outcome === 'retired')
        throw new HttpError(409, 'A retired machine cannot be serviced', undefined, 'MACHINE_RETIRED');
      await announceChange(id);
      return load(id);
    },
  };
}
