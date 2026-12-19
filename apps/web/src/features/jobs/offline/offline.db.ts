// The phone's own small database (IndexedDB, through Dexie) for work done without signal. It holds the least that
// is needed: the day's job list so it can still be read, and the start and finish of jobs not yet sent.
// A draft is deleted as soon as it is sent, and everything is cleared when someone signs in or out.
import Dexie, { type EntityTable } from 'dexie';
import type { OperatorJob } from '@dharti/shared';

/** What the operator typed for the end of a job. `endedAt` is the moment they tapped Finish, kept for later. */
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

  constructor() {
    super('dharti-offline');
    this.version(1).stores({ drafts: 'bookingId', days: 'date' });
  }
}

const db = new OfflineDatabase();
const listeners = new Set<() => void>();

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
  list: async () => (await db.drafts.toArray()).sort((a, b) => a.savedAt.localeCompare(b.savedAt)),
  get: (bookingId: number) => db.drafts.get(bookingId),

  /** Saves or adds to the draft of one job. Starting and then finishing offline makes one draft with both. */
  async save(
    bookingId: number,
    change: Partial<Omit<JobDraft, 'bookingId' | 'savedAt' | 'revision'>>,
  ): Promise<void> {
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
    notify();
  },

  /**
   * Reads the draft and replaces it (or deletes it, when `change` gives null) in one transaction. The sender uses
   * this to acknowledge what it sent while the operator may have changed the draft meanwhile.
   */
  async settle(
    bookingId: number,
    change: (current: JobDraft | undefined) => JobDraft | null | undefined,
  ): Promise<void> {
    await db.transaction('rw', db.drafts, async () => {
      const next = change(await db.drafts.get(bookingId));
      if (next === null) await db.drafts.delete(bookingId);
      else if (next !== undefined) await db.drafts.put(next);
    });
    notify();
  },

  async remove(bookingId: number): Promise<void> {
    await db.drafts.delete(bookingId);
    notify();
  },
};

export const dayStore = {
  /** Keeps the day's jobs and drops older days, so nothing about past work stays on the phone. */
  async save(snapshot: DaySnapshot): Promise<void> {
    await db.days.where('date').below(snapshot.date).delete();
    await db.days.put(snapshot);
  },
  get: (date: string) => db.days.get(date),
};

/** Wipes the phone's offline data. Called on sign-in and sign-out so one person's farmers never reach the next. */
export async function clearOfflineData(): Promise<void> {
  await Promise.all([db.drafts.clear(), db.days.clear()]);
  notify();
}
