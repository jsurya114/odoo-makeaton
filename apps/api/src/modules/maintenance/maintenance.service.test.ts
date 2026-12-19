// Proves the breakdown rules without a database: an impossible repair time is refused before anything is saved,
// the owner, staff and mechanic are alerted in their language, and every waiting farmer is told once.

import { describe, expect, it, vi } from 'vitest';
import type { BreakdownCreateInput } from '@dharti/shared';
import type { MaintenanceStore, SavedBreakdown } from './maintenance.queries.ts';
import { MAINTENANCE_CHANGED, createMaintenanceService, type MessageQueue } from './maintenance.service.ts';

const NOW = new Date('2026-12-19T10:00:00.000Z');

const saved: SavedBreakdown = {
  maintenanceEventId: 7,
  machineId: 9,
  machineCode: 'CH-01',
  machineTypeName: 'Combine harvester',
  engineHours: '900.0',
  village: null,
  releasedBookingIds: [],
  waitingFarmers: [
    {
      bookingId: 31,
      fullName: 'Kamla Bai Yadav',
      phone: '7000000002',
      language: 'hi',
      serviceName: 'Combine Harvester',
      serviceNameHi: 'कंबाइन हार्वेस्टर',
    },
    {
      bookingId: 32,
      fullName: 'Ramesh Patel',
      phone: '7000000001',
      language: 'en',
      serviceName: 'Combine Harvester',
      serviceNameHi: 'कंबाइन हार्वेस्टर',
    },
  ],
  staffPhones: ['9000000020', '9000000021'],
};

const input: BreakdownCreateInput = {
  description: 'Thresher belt snapped',
  expectedBackAt: '2026-12-20T18:00:00+05:30',
};

function build(store: Partial<MaintenanceStore> = {}, savedResult: SavedBreakdown = saved) {
  const outbox: MessageQueue & { queue: ReturnType<typeof vi.fn> } = {
    queue: vi.fn(async () => ({ id: 1, created: true })),
  };
  const saveBreakdown = vi.fn(
    async (
      _machineId: number,
      _input: BreakdownCreateInput,
      _reportedBy: number,
      _now: Date,
      queueMessages: (outbox: MessageQueue, saved: SavedBreakdown) => Promise<void>,
    ) => {
      await queueMessages(outbox, savedResult);
      return savedResult;
    },
  );
  const notify = vi.fn(async () => {});
  const service = createMaintenanceService(
    {
      listServiceDue: async () => [],
      countServiceDue: async () => 0,
      saveBreakdown,
      ...store,
    },
    notify,
    () => NOW,
  );
  return { service, saveBreakdown, outbox, notify };
}

describe('reportBreakdown', () => {
  it.each([
    ['in the past', '2026-12-19T09:00:00Z'],
    ['more than 30 days away', '2027-02-01T10:00:00Z'],
  ])('refuses a repair time %s before saving anything', async (_label, expectedBackAt) => {
    const { service, saveBreakdown } = build();
    await expect(service.reportBreakdown(9, { ...input, expectedBackAt }, 2)).rejects.toMatchObject({
      status: 400,
      fields: { expectedBackAt: expect.any(String) },
    });
    expect(saveBreakdown).not.toHaveBeenCalled();
  });

  it('alerts the owner and staff in English and the mechanic in Hindi, once each', async () => {
    const { service, outbox } = build();
    const report = await service.reportBreakdown(
      9,
      { ...input, mechanicName: 'Rafiq', mechanicPhone: '9826012345' },
      2,
    );
    const alerts = outbox.queue.mock.calls
      .map(([message]) => message)
      .filter((m) => m.templateCode === 'breakdown_alert');
    expect(alerts.map((m) => [m.toPhone, m.language])).toEqual([
      ['9000000020', 'en'],
      ['9000000021', 'en'],
      ['9826012345', 'hi'],
    ]);
    expect(alerts[2]).toMatchObject({
      params: { machine_name: 'CH-01 (Combine harvester)', village_name: 'यार्ड', engine_hours: '900.0' },
      dedupeKey: 'breakdown:7:alert:9826012345',
    });
    expect(report.peopleAlerted).toBe(3);
  });

  it('tells each waiting farmer, naming the service in their language', async () => {
    const { service, outbox } = build();
    const report = await service.reportBreakdown(9, input, 2);
    const waits = outbox.queue.mock.calls
      .map(([message]) => message)
      .filter((m) => m.templateCode === 'breakdown_wait');
    expect(waits).toEqual([
      {
        toPhone: '7000000002',
        templateCode: 'breakdown_wait',
        language: 'hi',
        params: { farmer_name: 'Kamla Bai Yadav', machine_name: 'कंबाइन हार्वेस्टर' },
        dedupeKey: 'breakdown:7:booking:31',
      },
      expect.objectContaining({
        language: 'en',
        params: { farmer_name: 'Ramesh Patel', machine_name: 'Combine Harvester' },
      }),
    ]);
    expect(report).toMatchObject({ maintenanceEventId: 7, machineCode: 'CH-01', farmersNotified: 2 });
  });

  it('names the village of the job the machine was on', async () => {
    const { service, outbox } = build({}, { ...saved, village: { name: 'Hatod', nameHi: 'हातोद' } });
    await service.reportBreakdown(9, input, 2);
    expect(outbox.queue.mock.calls[0]![0].params.village_name).toBe('Hatod');
  });

  it('does not report success when a required message cannot be queued', async () => {
    const { service, outbox, notify } = build();
    outbox.queue.mockImplementationOnce(async () => ({ id: 1, created: true }));
    outbox.queue.mockImplementationOnce(async () => {
      throw new Error('outbox unavailable');
    });
    await expect(service.reportBreakdown(9, input, 2)).rejects.toThrow('outbox unavailable');
    expect(notify).not.toHaveBeenCalled();
  });

  it('announces the change so the workshop and booking screens refresh', async () => {
    const { service, notify } = build();
    await service.reportBreakdown(9, input, 2);
    expect(notify).toHaveBeenCalledWith({ name: MAINTENANCE_CHANGED, data: { machineId: 9 } });
  });
});

describe('listServiceDue', () => {
  it('returns a page with its total', async () => {
    const { service } = build({ countServiceDue: async () => 12 });
    const page = await service.listServiceDue({ page: 1, pageSize: 5, dueOnly: false });
    expect(page).toMatchObject({ total: 12, pages: 3, page: 1, pageSize: 5 });
  });
});
