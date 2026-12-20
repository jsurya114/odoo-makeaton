// The sign-in sessions behind refresh tokens: one row for each sign-in, holding a SHA-256 of the refresh token id that
// may be used next. Each refresh swaps the id, so a copied token works once at most; an id that was already swapped
// ends the session. Only hashes are stored, never the token id.

import { createHash } from 'node:crypto';
import { sql, type Kysely } from 'kysely';
import type { Database } from '../../lib/db.ts';

/** However often it is refreshed, a session stops being refreshable this many days after the sign-in. */
export const MAX_SESSION_DAYS = 30;
/**
 * Two tabs can refresh at the same moment, and a phone can lose the answer to a refresh: the ids swapped out in the
 * last normal refresh still count for this long, and each gives a fresh id again.
 */
export const REFRESH_GRACE_SECONDS = 120;
/** A burst of replays in one grace period cannot grow the list of accepted ids without end. */
const MAX_RECENT_IDS = 8;

/**
 * `rotated`: the id was current, or was swapped out within the grace period (another tab, or an answer the phone
 * never got), so a fresh id is issued and new cookies are sent.
 * `refused`: unknown, revoked or too old. An old id that comes back after the grace period is reuse, and also ends
 * the session.
 */
export type RotateResult = 'rotated' | 'refused';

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
      const live = (query: ReturnType<typeof db.updateTable<'login_session'>>) =>
        query
          .where('id', '=', sessionId)
          .where('user_id', '=', userId)
          .where('revoked_at', 'is', null)
          .where('signed_in_at', '>', sql<Date>`now() - make_interval(days => ${MAX_SESSION_DAYS})`);
      // One statement, so two refreshes with the same id cannot both win.
      const won = await live(
        db
          .updateTable('login_session')
          .set({
            previous_hashes: sql`ARRAY[token_hash]`,
            token_hash: hashOf(nextId),
            rotated_at: sql`now()`,
          })
          .where('token_hash', '=', presented),
      )
        .returning('id')
        .executeTakeFirst();
      if (won) return 'rotated';

      // An id swapped out within the grace period: another tab got there first, or the answer was lost on the way.
      // The old ids stay accepted, and the time of the swap does not move, so the grace period cannot be stretched.
      const replayed = await live(
        db
          .updateTable('login_session')
          .set({
            previous_hashes: sql`previous_hashes || token_hash`,
            token_hash: hashOf(nextId),
          })
          .where(sql<boolean>`${presented} = ANY (previous_hashes)`)
          .where(sql<boolean>`rotated_at > now() - make_interval(secs => ${REFRESH_GRACE_SECONDS})`)
          .where(sql<boolean>`cardinality(previous_hashes) < ${MAX_RECENT_IDS}`),
      )
        .returning('id')
        .executeTakeFirst();
      if (replayed) return 'rotated';

      // Otherwise the session is open and the id is not the current one, so it is an old one and a copy of it exists:
      // end the session for everyone. (A gone, ended or too old session has nothing left to end.)
      await db
        .updateTable('login_session')
        .set({ revoked_at: sql`now()` })
        .where('id', '=', sessionId)
        .where('user_id', '=', userId)
        .where('token_hash', '<>', presented)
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
    previous: string[];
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
        previous: [],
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
      if (now() - row.signedInAt > MAX_SESSION_DAYS * 86_400_000) return 'refused';
      if (row.hash === presented) {
        Object.assign(row, { previous: [row.hash], hash: hashOf(nextId), rotatedAt: now() });
        return 'rotated';
      }
      if (
        row.previous.includes(presented) &&
        now() - row.rotatedAt < REFRESH_GRACE_SECONDS * 1000 &&
        row.previous.length < MAX_RECENT_IDS
      ) {
        Object.assign(row, { previous: [...row.previous, row.hash], hash: hashOf(nextId) });
        return 'rotated';
      }
      row.revoked = true;
      return 'refused';
    },
    async revoke(sessionId) {
      const row = rows.get(sessionId);
      if (row) row.revoked = true;
    },
  };
}
