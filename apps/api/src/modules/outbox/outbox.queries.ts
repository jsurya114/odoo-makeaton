// All SQL for the message outbox. A store is built from a Kysely instance or a transaction, so a booking
// can queue its confirmation in the same transaction as the booking itself.

import { sql, type Kysely } from 'kysely';
import type { LanguageCode, OutboxItem, OutboxStatus } from '@dharti/shared';
import type { CursorPosition } from '../../lib/cursor.ts';
import type { Database } from '../../lib/db.ts';

export interface NewOutboxMessage {
  toPhone: string;
  templateCode: string;
  language: LanguageCode;
  body: string;
  dedupeKey?: string | undefined;
}

/** A listed message with the database's own text for its timestamp, which the cursor needs. */
export type OutboxRow = OutboxItem & { cursorAt: string };

export interface OutboxStore {
  findTemplate(code: string, language: LanguageCode): Promise<string | undefined>;
  /** Returns the new id, or undefined when a message with the same dedupe key is already there. */
  insert(message: NewOutboxMessage): Promise<number | undefined>;
  /** Newest first. Asks for one row more than the limit so the caller can tell whether there is a next page. */
  list(status: OutboxStatus, limit: number, after: CursorPosition | undefined): Promise<OutboxRow[]>;
  /** Moves a queued message to sent or failed. Returns false when it was not queued or does not exist. */
  finish(id: number, status: 'sent' | 'failed'): Promise<boolean>;
  exists(id: number): Promise<boolean>;
}

const toRow = (row: Record<string, unknown>): OutboxRow => ({
  id: Number(row.id),
  toPhone: String(row.to_phone),
  templateCode: String(row.template_code),
  language: row.language as LanguageCode,
  body: String(row.body),
  status: row.status as OutboxStatus,
  createdAt: new Date(row.created_at as string).toISOString(),
  sentAt: row.sent_at ? new Date(row.sent_at as string).toISOString() : null,
  cursorAt: String(row.cursor_at),
});

export function createOutboxStore(db: Kysely<Database>): OutboxStore {
  return {
    async findTemplate(code, language) {
      const row = await db
        .selectFrom('message_template')
        .select('body')
        .where('code', '=', code)
        .where('language', '=', language)
        .executeTakeFirst();
      return row?.body;
    },

    async insert(message) {
      const row = await db
        .insertInto('notification_outbox')
        .values({
          to_phone: message.toPhone,
          template_code: message.templateCode,
          language: message.language,
          body: message.body,
          dedupe_key: message.dedupeKey ?? null,
        })
        .onConflict((oc) => oc.column('dedupe_key').doNothing())
        .returning('id')
        .executeTakeFirst();
      return row ? Number(row.id) : undefined;
    },

    async list(status, limit, after) {
      const rows = await db
        .selectFrom('notification_outbox')
        .select([
          'id',
          'to_phone',
          'template_code',
          'language',
          'body',
          'status',
          'created_at',
          'sent_at',
          sql<string>`created_at::text`.as('cursor_at'),
        ])
        .where('status', '=', status)
        // Keyset: everything strictly older than the last row sent. id breaks ties between equal timestamps.
        .$call((qb) =>
          after ? qb.where(sql<boolean>`(created_at, id) < (${after.at}::timestamptz, ${after.id})`) : qb,
        )
        .orderBy('created_at', 'desc')
        .orderBy('id', 'desc')
        .limit(limit + 1)
        .execute();
      return rows.map(toRow);
    },

    async finish(id, status) {
      const row = await db
        .updateTable('notification_outbox')
        .set({ status, sent_at: status === 'sent' ? sql`now()` : null })
        .where('id', '=', id)
        .where('status', '=', 'queued')
        .returning('id')
        .executeTakeFirst();
      return row !== undefined;
    },

    async exists(id) {
      return (
        (await db.selectFrom('notification_outbox').select('id').where('id', '=', id).executeTakeFirst()) !==
        undefined
      );
    },
  };
}
