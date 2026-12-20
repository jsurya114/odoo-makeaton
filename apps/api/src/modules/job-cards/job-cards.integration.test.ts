// Runs the offline start against a real PostgreSQL database that has been migrated and seeded (npm run db:reset),
// with the job_card.client_uuid column and its unique key from migration 0006. It is skipped unless
// API_TEST_DATABASE_URL is set, and refuses any database whose name does not contain "test". It takes two jobs the
// seed has not started, and deletes only the cards it made, so it can run again on the same database.
//
//   createdb agri_test && DATABASE_URL=postgres://localhost/agri_test npm run db:reset
//   API_TEST_DATABASE_URL=postgres://localhost/agri_test npm test -w @dharti/api

import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb } from '../../lib/db.ts';
import { createJobCardsStore } from './job-cards.queries.ts';

const url = process.env.API_TEST_DATABASE_URL;

describe.skipIf(!url)('offline job start against PostgreSQL', () => {
  let db: ReturnType<typeof createDb>;
  let store: ReturnType<typeof createJobCardsStore>;
  const made: string[] = [];
  let first: { bookingId: number; operatorId: number; day: string };
  let second: { bookingId: number; operatorId: number };
  const uuid = () => {
    const id = randomUUID();
    made.push(id);
    return id;
  };
  const start = (job: { bookingId: number; operatorId: number }, clientUuid?: string) =>
    store.startCard({
      ...job,
      startedAt: new Date(),
      hourMeterStart: '1200.0',
      ...(clientUuid ? { clientUuid } : {}),
    });

  beforeAll(async () => {
    const name = new URL(url!).pathname;
    if (!/test/i.test(name))
      throw new Error(`Refusing to use database ${name}: its name must contain "test"`);
    db = createDb(url!);
    store = createJobCardsStore(db);
    const rows = (
      await sql<{ booking_id: number; operator_id: number; day: string }>`
        SELECT booking_id, operator_id, ((starts_at AT TIME ZONE 'Asia/Kolkata')::date)::text AS day
        FROM operator_job WHERE job_card_id IS NULL ORDER BY booking_id LIMIT 2`.execute(db)
    ).rows;
    if (rows.length < 2)
      throw new Error('The seed needs two jobs that have not started: run npm run db:reset');
    first = {
      bookingId: Number(rows[0]!.booking_id),
      operatorId: Number(rows[0]!.operator_id),
      day: rows[0]!.day,
    };
    second = { bookingId: Number(rows[1]!.booking_id), operatorId: Number(rows[1]!.operator_id) };
  });

  afterAll(async () => {
    if (made.length > 0) await db.deleteFrom('job_card').where('client_uuid', 'in', made).execute();
    await db?.destroy();
  });

  it('returns the same card when the phone sends the same start again', async () => {
    const id = uuid();
    const sent = await start(first, id);
    expect(sent.outcome).toBe('started');
    expect(await start(first, id)).toEqual(sent);
  });

  it('refuses an offline id that already made a card for another job', async () => {
    expect(await start(second, made[0])).toEqual({ outcome: 'uuid_taken' });
  });

  it('makes one card when two copies of a start arrive at the same moment', async () => {
    const id = uuid();
    const [a, b] = await Promise.all([start(second, id), start(second, id)]);
    expect(a.outcome).toBe('started');
    expect(b).toEqual(a);
    const cards = await db
      .selectFrom('job_card')
      .select('id')
      .where('booking_id', '=', second.bookingId)
      .execute();
    expect(cards).toHaveLength(1);
  });

  it('answers a second start without an offline id as already started', async () => {
    expect(await start(first)).toEqual({ outcome: 'already_started' });
  });

  it('lists a started job with its card and start reading, so a phone can finish it offline', async () => {
    const jobs = await store.listJobs(
      { operatorId: first.operatorId, date: first.day },
      { page: 1, pageSize: 100 },
    );
    const job = jobs.find((item) => item.bookingId === first.bookingId);
    expect(job).toMatchObject({ stage: 'working', hourMeterStart: '1200.0' });
    expect(job?.jobCardId).not.toBeNull();
  });
});
