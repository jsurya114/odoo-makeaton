// Reads the operator's day: from the server when there is signal, keeping a copy on the phone, and from that copy
// when there is none. Kept free of the database and the network so the switch between people can be tested.
import type { OperatorJob, PageResult } from '@dharti/shared';
import { ApiError } from '../../../lib/api-client';
import type { DaySnapshot } from './offline.db';

export interface DayDeps {
  /** Who is signed in right now, or null. */
  currentUser(): number | null;
  fetchPage(): Promise<PageResult<OperatorJob>>;
  save(userId: number, snapshot: DaySnapshot): Promise<void>;
  read(userId: number, date: string): Promise<DaySnapshot | undefined>;
}

export type DayRequest = { date: string; page: number; pageSize: number; keepDay: boolean };

/** Cuts a saved day into the page that was asked for, in the same shape the API answers with. */
export function pageOf(jobs: OperatorJob[], { page, pageSize }: DayRequest): PageResult<OperatorJob> {
  const start = (page - 1) * pageSize;
  return {
    items: jobs.slice(start, start + pageSize),
    total: jobs.length,
    page,
    pageSize,
    pages: Math.max(1, Math.ceil(jobs.length / pageSize)),
  };
}

export async function loadDay(request: DayRequest, deps: DayDeps): Promise<PageResult<OperatorJob>> {
  // Who asked is fixed when the request starts. An answer that arrives after they signed out or someone else
  // signed in belongs to nobody on this phone now: it is neither kept nor answered from the next person's copy.
  const userId = deps.currentUser();
  const stillTheirs = () => userId !== null && deps.currentUser() === userId;
  try {
    const result = await deps.fetchPage();
    if (deps.currentUser() !== userId) throw new Error('Session changed');
    if (request.keepDay && stillTheirs())
      void deps.save(userId!, { date: request.date, jobs: result.items }).catch(() => undefined);
    return result;
  } catch (error: unknown) {
    // An answer from the server, even an error, is shown as it is. Only a missing connection falls back.
    if (error instanceof ApiError || !stillTheirs()) throw error;
    const saved = await deps.read(userId!, request.date);
    if (!stillTheirs() || !saved) throw error;
    return pageOf(saved.jobs, request);
  }
}
