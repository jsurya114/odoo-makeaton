// The phone's own small database (IndexedDB, through Dexie) for work done without signal. It holds the least that
// is needed: the day's job list so it can still be read, and the start and finish of jobs not yet sent.
// Each signed-in person gets a database of their own, so one person's farmers and unsent work can never be read
// or sent under another person's account. A draft is deleted as soon as it is sent, and a person's database is
// deleted when they sign out or someone else signs in on the phone.
import Dexie, { type EntityTable } from 'dexie';
import type { OperatorJob } from '@dharti/shared';

export type FinishDraft = {
  hourMeterEnd: string;
  endedAt: string;
  areaCoveredAcres: string;
  downtimeMinutes: number;
  downtimeReason?: string | undefined;
};

/** The start of a job. `clientUuid` lets the server save one card even if this start is sent twice. */
export type StartDraft = { clientUuid: string; hourMeterStart: string; startedAt: string };

/** One job's unsent work. A job started online but finished offline has a `cardId` and only a finish. */
export type JobDraft = {
  bookingId: number;
  savedAt: string;
  /** Goes up on every save. The sender acknowledges only the revision it sent, so newer work is never deleted. */
  revision: number;
  cardId?: number | undefined;
  start?: StartDraft | undefined;
  finish?: FinishDraft | undefined;
  /** Set when the server refused the draft for a reason the operator has to look at. It is not retried. */
  failed?: string | undefined;
};

export type DaySnapshot = { date: string; jobs: OperatorJob[] };

class OfflineDatabase extends Dexie {
  drafts!: EntityTable<JobDraft, 'bookingId'>;
  days!: EntityTable<DaySnapshot, 'date'>;

  constructor(name: string) {
    super(name);
    this.version(1).stores({ drafts: 'bookingId', days: 'date' });
  }
}

const OWNER_KEY = 'dharti-offline-owner';
/** The one database the app used before each person had their own. Deleted, so nothing in it outlives the change. */
const SHARED_DATABASE = 'dharti-offline';
const databaseName = (userId: number | string) => `dharti-offline-u${userId}`;

/** The signed-in person and their database. Every read and write goes through it; with no one signed in, none do. */
export type OfflineSession = Readonly<{ userId: number; generation: number }>;
let active: { session: OfflineSession; db: OfflineDatabase } | null = null;
let generation = 0;
// Serialise database deletion/opening: asynchronous operations must not reopen a stale account.
let transitions = Promise.resolve();

function enqueue(work: () => Promise<void>): Promise<void> {
  const result = transitions.then(work);
  transitions = result.catch(() => undefined);
  return result;
}
const listeners = new Set<() => void>();

/** The person whose offline data is open, or null. A request records it when it starts, to compare on return. */
export function offlineUserId(): number | null {
  return active?.session.userId ?? null;
}

/** The database of `userId` if that person is still the one signed in, else null (they signed out or switched). */
function databaseOf(userId?: number): OfflineDatabase | null {
  if (!active || (userId !== undefined && active.session.userId !== userId)) return null;
  return active.db;
}

/** A token for this particular session, not just the user's id. */
export function offlineSession(): OfflineSession | null {
  return active?.session ?? null;
}

/** Screens listen here to redraw when a draft is saved, sent or discarded. */
export function onDraftsChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notify(): void {
  listeners.forEach((listener) => listener());
}

export const draftStore = {
  /** Oldest first, so jobs are sent in the order the work was done. */
  list: async () => {
    const db = databaseOf();
    if (!db) return [];
    const drafts = await db.drafts.toArray();
    return databaseOf() === db ? drafts.sort((a, b) => a.savedAt.localeCompare(b.savedAt)) : [];
  },
  get: (bookingId: number) => databaseOf()?.drafts.get(bookingId),

  /** Saves or adds to the draft of one job. Starting and then finishing offline makes one draft with both. */
  async save(
    session: OfflineSession | null,
    bookingId: number,
    change: Partial<Omit<JobDraft, 'bookingId' | 'savedAt' | 'revision'>>,
  ): Promise<boolean> {
    const db = session && active?.session === session ? active.db : null;
    if (!db) return false;
    // One transaction, so a save that lands while a draft is being sent is not mixed up with the sender's update.
    await db.transaction('rw', db.drafts, async () => {
      const existing = await db.drafts.get(bookingId);
      await db.drafts.put({
        ...existing,
        ...change,
        bookingId,
        savedAt: existing?.savedAt ?? new Date().toISOString(),
        revision: (existing?.revision ?? 0) + 1,
        failed: undefined,
      });
    });
    if (active?.session !== session) return false;
    notify();
    return true;
  },

  async remove(bookingId: number): Promise<void> {
    await databaseOf()?.drafts.delete(bookingId);
    notify();
  },

  /**
   * The drafts of one person, for the sender. Once that person signs out or someone else signs in, it lists
   * nothing, changes nothing and reports inactive, so a send that was under way cannot touch the next person's
   * drafts or carry on under their account.
   */
  forUser(userId: number) {
    const db = databaseOf(userId);
    const stillActive = () => db !== null && databaseOf(userId) === db;
    return {
      active: stillActive,
      list: async () => (stillActive() ? draftStore.list() : []),
      /**
       * Reads the draft and replaces it (or deletes it, when `change` gives null) in one transaction. The sender
       * uses this to acknowledge what it sent while the operator may have changed the draft meanwhile.
       */
      async settle(
        bookingId: number,
        change: (current: JobDraft | undefined) => JobDraft | null | undefined,
      ): Promise<void> {
        if (!db || !stillActive()) return;
        await db.transaction('rw', db.drafts, async () => {
          const next = change(await db.drafts.get(bookingId));
          if (next === null) await db.drafts.delete(bookingId);
          else if (next !== undefined) await db.drafts.put(next);
        });
        notify();
      },
    };
  },
};

export const dayStore = {
  /**
   * Keeps the day's jobs and drops older days, so nothing about past work stays on the phone. `userId` is who was
   * signed in when the request started: an answer that comes back after they signed out or someone else signed
   * in is not kept.
   */
  async save(userId: number, snapshot: DaySnapshot): Promise<void> {
    const db = databaseOf(userId);
    if (!db) return;
    await db.days.where('date').below(snapshot.date).delete();
    await db.days.put(snapshot);
  },
  /** The saved day of `userId`, only while that person is the one signed in. */
  async get(userId: number, date: string) {
    const db = databaseOf(userId);
    const day = await db?.days.get(date);
    return databaseOf(userId) === db ? day : undefined;
  },
};

/**
 * Opens the offline data of the person who just signed in, or whose session the app found on opening. Signing in
 * again as the same person after a session ran out keeps their unsent work. Another person's data, and the old
 * shared database, are deleted first, so one person's farmers never reach the next.
 */
export async function openOfflineData(userId: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted || active?.session.userId === userId) return;
  suspendOfflineData();
  const requested = generation;
  const current = () => requested === generation && !signal?.aborted;
  await enqueue(async () => {
    if (!current()) return;
    const previous = localStorage.getItem(OWNER_KEY);
    if (previous !== null && previous !== String(userId)) await Dexie.delete(databaseName(previous));
    await Dexie.delete(SHARED_DATABASE);
    if (!current()) return;
    localStorage.setItem(OWNER_KEY, String(userId));
    active = { session: { userId, generation: requested }, db: new OfflineDatabase(databaseName(userId)) };
    notify();
  });
}

/** Invalidates in-flight work immediately when authentication changes, without deleting same-user drafts. */
export function suspendOfflineData(): void {
  generation += 1;
  active?.db.close();
  active = null;
  notify();
}

/** Deletes the signed-in person's offline data and closes it. Called on sign-out. */
export async function clearOfflineData(): Promise<void> {
  suspendOfflineData();
  await enqueue(async () => {
    const previous = localStorage.getItem(OWNER_KEY);
    localStorage.removeItem(OWNER_KEY);
    if (previous !== null) await Dexie.delete(databaseName(previous));
  });
}
