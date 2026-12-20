// Reminders for unpaid dues (PS-24) and late tools (PS-18). Each leaves one message in the outbox for staff to
// pass on. The dedupe key holds the day in India, so a farmer is reminded about the same thing once a day at most.

import { formatMoney, type ReminderResult } from '@dharti/shared';
import { HttpError } from '../../lib/http-error.ts';
import type { OutboxService } from '../outbox/outbox.service.ts';
import type { RemindersStore } from './reminders.queries.ts';

export type RemindersService = ReturnType<typeof createRemindersService>;

/** The templates already print "₹" in front of an amount. */
const amountText = (amount: string) => formatMoney(amount).replace('₹', '');

export function createRemindersService(store: RemindersStore, outbox: Pick<OutboxService, 'queue'>) {
  return {
    async remindDues(farmerId: number): Promise<ReminderResult> {
      const dues = await store.findDues(farmerId);
      if (!dues) throw new HttpError(404, 'Farmer not found');
      if (!dues.isDue) throw new HttpError(409, 'This farmer owes nothing', undefined, 'NOTHING_DUE');
      const { created } = await outbox.queue({
        toPhone: dues.phone,
        templateCode: 'dues_reminder',
        language: dues.language,
        params: { farmer_name: dues.fullName, balance: amountText(dues.balanceDue) },
        dedupeKey: `dues-reminder:farmer:${farmerId}:${dues.today}`,
      });
      return { created };
    },

    async remindTool(checkoutId: number): Promise<ReminderResult> {
      const tool = await store.findTool(checkoutId);
      if (!tool) throw new HttpError(404, 'Tool checkout not found');
      if (!tool.isLate) throw new HttpError(409, 'This tool is not late', undefined, 'TOOL_NOT_LATE');
      const { created } = await outbox.queue({
        toPhone: tool.phone,
        templateCode: 'tool_overdue',
        language: tool.language,
        params: {
          farmer_name: tool.fullName,
          tool_name: tool.toolName,
          due_date: tool.dueOn,
          daily_rate: amountText(tool.dailyRate),
        },
        dedupeKey: `tool-overdue:checkout:${checkoutId}:${tool.today}`,
      });
      return { created };
    },
  };
}
