// Workshop rules for machines (PS-19, PS-21): the service due list, and a breakdown that blocks the calendar,
// alerts the owner, staff and mechanic, and tells every waiting farmer in their own language.

import type {
  BreakdownCreateInput,
  BreakdownReport,
  LanguageCode,
  PageResult,
  ServiceDueItem,
  ServiceDueQuery,
} from '@dharti/shared';
import { MAX_REPAIR_DAYS, createPageResult } from '@dharti/shared';
import type { Notifier } from '../../lib/events.ts';
import { HttpError } from '../../lib/http-error.ts';
import { logger } from '../../lib/logger.ts';
import type { OutboxService } from '../outbox/outbox.service.ts';
import type { MaintenanceStore, SavedBreakdown } from './maintenance.queries.ts';

export const MAINTENANCE_CHANGED = 'maintenance.changed';
export const SCHEDULE_CHANGED = 'schedule.changed';
/** Staff read the alert in English (message templates: Hindi for farmers and mechanics, English for staff). */
const STAFF_LANGUAGE: LanguageCode = 'en';
const MECHANIC_LANGUAGE: LanguageCode = 'hi';
const YARD: Record<LanguageCode, string> = { hi: 'यार्ड', en: 'the yard' };
const DAY_MS = 24 * 60 * 60 * 1000;

export interface MaintenanceService {
  listServiceDue(query: ServiceDueQuery): Promise<PageResult<ServiceDueItem>>;
  reportBreakdown(
    machineId: number,
    input: BreakdownCreateInput,
    reportedBy: number,
  ): Promise<BreakdownReport>;
}

/** Only the part of the outbox this module uses (interface segregation). */
export type MessageQueue = Pick<OutboxService, 'queue'>;

/** Where the machine broke: the village of the job it was on, or the yard. */
function placeName(saved: SavedBreakdown, language: LanguageCode): string {
  if (!saved.village) return YARD[language];
  return language === 'hi' ? saved.village.nameHi : saved.village.name;
}

export function createMaintenanceService(
  store: MaintenanceStore,
  notify: Notifier,
  now: () => Date = () => new Date(),
): MaintenanceService {
  function checkExpectedBack(expectedBackAt: string, current: Date): void {
    const time = Date.parse(expectedBackAt);
    let message: string | undefined;
    if (time <= current.getTime()) message = 'Choose a time in the future';
    else if (time > current.getTime() + MAX_REPAIR_DAYS * DAY_MS)
      message = `Choose a time within ${MAX_REPAIR_DAYS} days`;
    if (message) throw new HttpError(400, message, { expectedBackAt: message }, 'VALIDATION');
  }

  /** One alert per person, in the language they read. The dedupe key stops a retry from sending it twice. */
  async function alertPeople(
    saved: SavedBreakdown,
    input: BreakdownCreateInput,
    outbox: MessageQueue,
  ): Promise<number> {
    const people: { phone: string; language: LanguageCode }[] = saved.staffPhones.map((phone) => ({
      phone,
      language: STAFF_LANGUAGE,
    }));
    if (input.mechanicPhone) people.push({ phone: input.mechanicPhone, language: MECHANIC_LANGUAGE });
    for (const person of people) {
      await outbox.queue({
        toPhone: person.phone,
        templateCode: 'breakdown_alert',
        language: person.language,
        params: {
          machine_name: `${saved.machineCode} (${saved.machineTypeName})`,
          village_name: placeName(saved, person.language),
          description: input.description,
          engine_hours: saved.engineHours,
        },
        dedupeKey: `breakdown:${saved.maintenanceEventId}:alert:${person.phone}`,
      });
    }
    return people.length;
  }

  async function tellWaitingFarmers(saved: SavedBreakdown, outbox: MessageQueue): Promise<number> {
    for (const farmer of saved.waitingFarmers) {
      await outbox.queue({
        toPhone: farmer.phone,
        templateCode: 'breakdown_wait',
        language: farmer.language,
        params: {
          farmer_name: farmer.fullName,
          machine_name: farmer.language === 'hi' ? farmer.serviceNameHi : farmer.serviceName,
        },
        dedupeKey: `breakdown:${saved.maintenanceEventId}:booking:${farmer.bookingId}`,
      });
    }
    return saved.waitingFarmers.length;
  }

  // The database work has committed before any event is announced, so a failed announcement is logged.
  async function announce(machineId: number): Promise<void> {
    try {
      await notify({ name: 'outbox.changed', data: {} });
      await notify({ name: MAINTENANCE_CHANGED, data: { machineId } });
      await notify({ name: SCHEDULE_CHANGED, data: { machineId } });
    } catch (error) {
      logger.warn('Could not announce a breakdown', { machineId, error: String(error) });
    }
  }

  return {
    async listServiceDue(query) {
      const [items, total] = await Promise.all([
        store.listServiceDue(query),
        store.countServiceDue(query.dueOnly),
      ]);
      return createPageResult(items, total, query);
    },

    async reportBreakdown(machineId, input, reportedBy) {
      const current = now();
      checkExpectedBack(input.expectedBackAt, current);
      const saved = await store.saveBreakdown(
        machineId,
        input,
        reportedBy,
        current,
        async (transactionalOutbox, result) => {
          await alertPeople(result, input, transactionalOutbox);
          await tellWaitingFarmers(result, transactionalOutbox);
        },
      );
      await announce(machineId);
      return {
        maintenanceEventId: saved.maintenanceEventId,
        machineId,
        machineCode: saved.machineCode,
        releasedBookingIds: saved.releasedBookingIds,
        farmersNotified: saved.waitingFarmers.length,
        peopleAlerted: saved.staffPhones.length + (input.mechanicPhone ? 1 : 0),
      };
    },
  };
}
