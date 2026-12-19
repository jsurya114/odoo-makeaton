// Input rules and response shapes for the message outbox (PS-5). We send no SMS or WhatsApp ourselves:
// staff read each queued message here and mark it sent once they have passed it on.

import { z } from 'zod';
import { OUTBOX_STATUSES, type LanguageCode, type OutboxStatus } from '../enums.ts';
import { cursorQuerySchema } from '../pagination.ts';

// The actionable list is the default; sent and failed messages are history.
export const outboxListQuerySchema = cursorQuerySchema.extend({
  status: z.enum(OUTBOX_STATUSES, { error: 'Choose queued, sent or failed' }).default('queued'),
});

export type OutboxListQuery = z.infer<typeof outboxListQuerySchema>;

export interface OutboxItem {
  id: number;
  toPhone: string;
  templateCode: string;
  language: LanguageCode;
  body: string;
  status: OutboxStatus;
  createdAt: string;
  sentAt: string | null;
}
