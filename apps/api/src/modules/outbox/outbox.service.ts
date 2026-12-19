// The outbox (PS-5): other modules call queue() to leave a message for a farmer, in the farmer's language,
// from a stored template. Nothing is sent by us; staff pass each queued message on and mark it sent.
// To queue inside a booking's transaction, build the store from that transaction: createOutboxStore(trx).

import type { CursorPageResult, LanguageCode, OutboxItem, OutboxListQuery } from '@dharti/shared';
import { decodeCursor, toCursorPage } from '../../lib/cursor.ts';
import { HttpError } from '../../lib/http-error.ts';
import { logger } from '../../lib/logger.ts';
import type { Notifier } from '../../lib/events.ts';
import type { OutboxStore } from './outbox.queries.ts';

export const OUTBOX_CHANGED = 'outbox.changed';

export interface QueueRequest {
  toPhone: string;
  templateCode: string;
  language: LanguageCode;
  /** Values for the {placeholders} in the template. */
  params: Record<string, string | number>;
  /** Queuing the same key twice leaves one message, for example "dues-reminder:farmer:42:2026-W51". */
  dedupeKey?: string;
}

export interface OutboxService {
  /** Returns the message id, and whether this call created it (false when the dedupe key was already used). */
  /**
   * Leaves a message for a farmer. Inside a transaction, pass { announce: false } and call announceChanged()
   * after the commit: an announcement sent before it would reach screens that cannot see the row yet.
   */
  queue(
    request: QueueRequest,
    options?: { announce?: boolean },
  ): Promise<{ id: number | null; created: boolean }>;
  /** Tells open screens the outbox changed. For a caller that queued with { announce: false } and has committed. */
  announceChanged(id: number | null): Promise<void>;
  list(query: OutboxListQuery): Promise<CursorPageResult<OutboxItem>>;
  markSent(id: number): Promise<void>;
  markFailed(id: number): Promise<void>;
}

const PLACEHOLDER = /\{(\w+)\}/g;

/**
 * Fills {placeholders} from params. A farmer must never receive "{operator_name}", so a placeholder
 * without a value is an error, listed by name, and nothing is queued.
 */
export function renderTemplate(body: string, params: Record<string, string | number>): string {
  const missing = new Set<string>();
  const text = body.replace(PLACEHOLDER, (placeholder, name: string) => {
    if (!(name in params)) {
      missing.add(name);
      return placeholder;
    }
    return String(params[name]);
  });
  if (missing.size > 0) throw new Error(`Message template needs a value for: ${[...missing].join(', ')}`);
  return text;
}

export function createOutboxService(store: OutboxStore, notify: Notifier): OutboxService {
  // The message is already saved when we announce it, so a failed announcement is logged, not returned.
  async function announce(id: number | null): Promise<void> {
    try {
      await notify({ name: OUTBOX_CHANGED, data: id === null ? {} : { id } });
    } catch (error) {
      logger.warn('Could not announce an outbox change', { id, error: String(error) });
    }
  }

  async function finish(id: number, status: 'sent' | 'failed'): Promise<void> {
    if (await store.finish(id, status)) return announce(id);
    if (!(await store.exists(id))) throw new HttpError(404, 'Message not found');
    throw new HttpError(409, 'That message has already been handled', undefined, 'OUTBOX_HANDLED');
  }

  return {
    announceChanged: announce,

    async queue(request, options = {}) {
      const template = await store.findTemplate(request.templateCode, request.language);
      if (template === undefined)
        throw new Error(`No ${request.language} message template named ${request.templateCode}`);
      const id = await store.insert({
        toPhone: request.toPhone,
        templateCode: request.templateCode,
        language: request.language,
        body: renderTemplate(template, request.params),
        dedupeKey: request.dedupeKey,
      });
      if (id !== undefined && options.announce !== false) await announce(id);
      return { id: id ?? null, created: id !== undefined };
    },

    async list({ status, limit, cursor }) {
      const rows = await store.list(status, limit, decodeCursor(cursor));
      const page = toCursorPage(rows, limit, (row) => ({ at: row.cursorAt, id: row.id }));
      return {
        items: page.items.map(({ cursorAt: _cursorAt, ...item }) => item),
        nextCursor: page.nextCursor,
      };
    },

    markSent: (id) => finish(id, 'sent'),
    markFailed: (id) => finish(id, 'failed'),
  };
}
