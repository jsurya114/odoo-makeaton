// Runs the sign-in session store against a real PostgreSQL database that has been migrated (npm run db:migrate).
// It is skipped unless API_TEST_DATABASE_URL is set, and refuses any database whose name does not contain "test".
// Each run uses a new phone number and leaves its rows behind.

import { Kysely, PostgresDialect, sql } from 'kysely';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../../lib/db.ts';
import { createSessionStore, type SessionStore } from './sessions.queries.ts';

const url = process.env.API_TEST_DATABASE_URL;

describe.skipIf(!url)('sign-in sessions against PostgreSQL', () => {
  let db: Kysely<Database>;
  let store: SessionStore;
  let userId = 0;

  beforeAll(async () => {
    if (!/test/i.test(new URL(url!).pathname)) throw new Error('The database name must contain "test"');
    db = new Kysely({
      dialect: new PostgresDialect({ pool: new pg.Pool({ connectionString: url, max: 10 }) }),
    });
    store = createSessionStore(db);
    const phone = `78${String(Date.now()).slice(-7)}1`;
    const user = await sql<{ id: string }>`INSERT INTO app_user (full_name, phone, role, password_hash)
      VALUES ('Session user', ${phone}, 'staff', 'x') RETURNING id`.execute(db);
    userId = Number(user.rows[0]!.id);
  });
  afterAll(async () => db.destroy());

  const setRow = (sessionId: string, changes: ReturnType<typeof sql>) =>
    sql`UPDATE login_session SET ${changes} WHERE id = ${sessionId}`.execute(db);

  it('swaps the id on each refresh and keeps only hashes', async () => {
    const id = await store.open(userId, 'one');
    expect(await store.rotate(id, userId, 'one', 'two')).toBe('rotated');
    expect(await store.rotate(id, userId, 'two', 'three')).toBe('rotated');
    const row = (
      await sql<{ token_hash: string }>`SELECT token_hash FROM login_session WHERE id = ${id}`.execute(db)
    ).rows[0]!;
    expect(row.token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.token_hash).not.toContain('three');
  });

  it('answers two refreshes with the same id, one after the other, with a fresh id each', async () => {
    const id = await store.open(userId, 'a');
    const results = await Promise.all([
      store.rotate(id, userId, 'a', 'b1'),
      store.rotate(id, userId, 'a', 'b2'),
    ]);
    // The second one is answered as a replay inside the overlap: it also gets a fresh id.
    expect(results).toEqual(['rotated', 'rotated']);
  });

  it('refuses a swapped id once the overlap has passed, and then ends the session', async () => {
    const id = await store.open(userId, 'x1');
    await store.rotate(id, userId, 'x1', 'x2');
    await setRow(id, sql`rotated_at = now() - interval '5 minutes'`);
    expect(await store.rotate(id, userId, 'x1', 'y')).toBe('refused');
    expect(await store.rotate(id, userId, 'x2', 'z')).toBe('refused');
    const row = await sql<{
      revoked_at: Date | null;
    }>`SELECT revoked_at FROM login_session WHERE id = ${id}`.execute(db);
    expect(row.rows[0]!.revoked_at).not.toBeNull();
  });

  it('recovers a lost answer: the id swapped out a moment ago works again, and its ids keep working', async () => {
    const id = await store.open(userId, 'l1');
    expect(await store.rotate(id, userId, 'l1', 'l2')).toBe('rotated');
    expect(await store.rotate(id, userId, 'l1', 'l3')).toBe('rotated'); // l2 never reached the phone
    expect(await store.rotate(id, userId, 'l2', 'l4')).toBe('rotated'); // a late answer carrying l2
    expect(await store.rotate(id, userId, 'l4', 'l5')).toBe('rotated');
    await setRow(id, sql`rotated_at = now() - interval '5 minutes'`);
    expect(await store.rotate(id, userId, 'l1', 'l6')).toBe('refused');
  });

  it('ends the session when an id from before the last swap comes back', async () => {
    const id = await store.open(userId, 'g1');
    await store.rotate(id, userId, 'g1', 'g2');
    await store.rotate(id, userId, 'g2', 'g3');
    expect(await store.rotate(id, userId, 'g1', 'g4')).toBe('refused'); // two swaps old
    expect(await store.rotate(id, userId, 'g3', 'g5')).toBe('refused'); // and the session is over
  });

  it('refuses another user, an unknown session and a revoked one', async () => {
    const id = await store.open(userId, 'r1');
    expect(await store.rotate(id, userId + 1, 'r1', 'r2')).toBe('refused');
    expect(await store.rotate('00000000-0000-4000-8000-000000000000', userId, 'r1', 'r2')).toBe('refused');
    await store.revoke(id);
    expect(await store.rotate(id, userId, 'r1', 'r2')).toBe('refused');
  });

  it('refuses a session 30 days after its sign-in', async () => {
    const id = await store.open(userId, 'old1');
    await setRow(id, sql`signed_in_at = now() - interval '31 days'`);
    expect(await store.rotate(id, userId, 'old1', 'old2')).toBe('refused');
  });
});
