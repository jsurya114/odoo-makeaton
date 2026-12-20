// The sign-in sessions behind refresh tokens: one row for each sign-in, holding a SHA-256 of the refresh token id that
// may be used next. Each refresh swaps the id, so a copied token works once at most; an id that was already swapped
// ends the session. Only hashes are stored, never the token id.

import { createHash } from 'node:crypto';
import { sql, type Kysely } from 'kysely';
import type { Database } from '../../lib/db.ts';

/** However often it is refreshed, a session stops being refreshable this many days after the sign-in. */
export const MAX_SESSION_DAYS = 30;
/** Two tabs can refresh at the same moment: the id that was just swapped out still counts for this long. */
export const REFRESH_GRACE_SECONDS = 10;

/**
 * `rotated`: the id was current and has been swapped, so new cookies are issued.
 * `repeat`: the id was swapped a moment ago by another tab, whose answer already carries the new cookies.
 * `refused`: unknown, revoked or too old. An old id that comes back (any id but the current one and, for a few
 * seconds, the one before it) is reuse, and also ends the session.
 */
export type RotateResult = 'rotated' | 'repeat' | 'refused';

export interface SessionStore {
  /** Starts a session for a sign-in and returns its id. `tokenId` is the id inside the first refresh token. */
  open(userId: number, tokenId: string): Promise<string>;
  rotate(sessionId: string, userId: number, presentedId: string, nextId: string): Promise<RotateResult>;
  /** Ends a session, for logout. Unknown sessions are ignored. */
  revoke(sessionId: string): Promise<void>;
}

const hashOf = (tokenId: string) => createHash('sha256').update(tokenId).digest('hex');

export function createSessionStore(db: Kysely<Database>): SessionStore {
  return {
    async open(userId, tokenId) {
      // Sessions past their last day can never refresh again, so they are cleared out as new ones begin.
      await db
        .deleteFrom('login_session')
        .where('signed_in_at', '<', sql<Date>`now() - make_interval(days => ${MAX_SESSION_DAYS + 1})`)
        .execute();
      const row = await db
        .insertInto('login_session')
        .values({ user_id: userId, token_hash: hashOf(tokenId) })
        .returning('id')
        .executeTakeFirstOrThrow();
      return String(row.id);
    },

    async rotate(sessionId, userId, presentedId, nextId) {
      const presented = hashOf(presentedId);
      // One statement, so two refreshes with the same id cannot both win.
      const won = await db
        .updateTable('login_session')
        .set({ previous_hash: sql`token_hash`, token_hash: hashOf(nextId), rotated_at: sql`now()` })
        .where('id', '=', sessionId)
        .where('user_id', '=', userId)
        .where('token_hash', '=', presented)
        .where('revoked_at', 'is', null)
        .where('signed_in_at', '>', sql<Date>`now() - make_interval(days => ${MAX_SESSION_DAYS})`)
        .returning('id')
        .executeTakeFirst();
      if (won) return 'rotated';

      const row = await db
        .selectFrom('login_session')
        .select([
          'token_hash',
          'previous_hash',
          sql<boolean>`rotated_at > now() - make_interval(secs => ${REFRESH_GRACE_SECONDS})`.as('is_recent'),
        ])
        .where('id', '=', sessionId)
        .where('user_id', '=', userId)
        .where('revoked_at', 'is', null)
        .executeTakeFirst();
      // The signature proves the server issued this id for this session. If the session is still open and the id is not
      // the current one, it is an old one, and a copy of it exists.
      if (!row || row.token_hash === presented) return 'refused'; // gone, ended, or too old (the update checks that)
      if (row.previous_hash === presented && row.is_recent) return 'repeat';
      // An old id came back after it was swapped: someone holds a copy. End the session for everyone.
      await db
        .updateTable('login_session')
        .set({ revoked_at: sql`now()` })
        .where('id', '=', sessionId)
        .where('revoked_at', 'is', null)
        .execute();
      return 'refused';
    },

    async revoke(sessionId) {
      await db
        .updateTable('login_session')
        .set({ revoked_at: sql`now()` })
        .where('id', '=', sessionId)
        .where('revoked_at', 'is', null)
        .execute();
    },
  };
}

/** Keeps sessions in memory with the same rules. For tests and for an app built without a database. */
export function createMemorySessionStore(now: () => number = Date.now): SessionStore {
  type Row = {
    userId: number;
    hash: string;
    previous: string | null;
    rotatedAt: number;
    signedInAt: number;
    revoked: boolean;
  };
  const rows = new Map<string, Row>();
  let counter = 0;
  return {
    async open(userId, tokenId) {
      const id = `00000000-0000-4000-8000-${String(++counter).padStart(12, '0')}`;
      rows.set(id, {
        userId,
        hash: hashOf(tokenId),
        previous: null,
        rotatedAt: 0,
        signedInAt: now(),
        revoked: false,
      });
      return id;
    },
    async rotate(sessionId, userId, presentedId, nextId) {
      const row = rows.get(sessionId);
      const presented = hashOf(presentedId);
      if (!row || row.userId !== userId || row.revoked) return 'refused';
      if (row.hash === presented) {
        if (now() - row.signedInAt > MAX_SESSION_DAYS * 86_400_000) return 'refused';
        Object.assign(row, { previous: row.hash, hash: hashOf(nextId), rotatedAt: now() });
        return 'rotated';
      }
      if (row.previous === presented && now() - row.rotatedAt < REFRESH_GRACE_SECONDS * 1000) return 'repeat';
      row.revoked = true;
      return 'refused';
    },
    async revoke(sessionId) {
      const row = rows.get(sessionId);
      if (row) row.revoked = true;
    },
  };
}
