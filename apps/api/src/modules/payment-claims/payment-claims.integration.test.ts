// Runs payment claims against a real PostgreSQL database that has been migrated and seeded (npm run db:reset).
// It is skipped unless API_TEST_DATABASE_URL is set, and refuses any database whose name does not contain "test".
// Each run uses new phone numbers and references and leaves its rows behind.

import { Kysely, PostgresDialect, sql } from 'kysely';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../../lib/db.ts';
import { mapDatabaseError } from '../../lib/db-errors.ts';
import { createPaymentQueries } from '../payments/payments.queries.ts';
import { createPaymentClaimsStore, type PaymentClaimsStore } from './payment-claims.queries.ts';

const url = process.env.API_TEST_DATABASE_URL;

describe.skipIf(!url)('payment claims against PostgreSQL', () => {
  let db: Kysely<Database>;
  let store: PaymentClaimsStore;
  let staffId = 0;
  const run = String(Date.now()).slice(-7);
  const ref = (n: number) => `TEST${run}${n}`;

  const one = async (query: ReturnType<typeof sql>) =>
    (await query.execute(db)).rows[0] as Record<string, unknown>;

  /** A new farmer with one bill of ₹1,000. */
  async function billedFarmer(n: number): Promise<number> {
    const farmer = await one(sql`INSERT INTO farmer (full_name, phone, village_id)
      VALUES ('Claim farmer', ${`7${n}${run}1`}, (SELECT min(id) FROM village)) RETURNING id`);
    const bill = await one(sql`INSERT INTO invoice (invoice_no, farmer_id, due_on, created_by)
      VALUES (${`TEST/${run}/${n}`}, ${Number(farmer.id)}, current_date, ${staffId}) RETURNING id`);
    await sql`INSERT INTO invoice_line (invoice_id, description, quantity, unit, rate)
      VALUES (${Number(bill.id)}, 'Work', 1, 'item', 1000)`.execute(db);
    return Number(farmer.id);
  }

  async function submit(farmerId: number, amount: string, reference: string): Promise<number> {
    const result = await store.submit(farmerId, { amount, reference });
    if (result.outcome !== 'saved') throw new Error(`Not saved: ${result.outcome}`);
    return result.id;
  }
  const codeOf = (error: unknown) => mapDatabaseError(error)?.code;

  beforeAll(async () => {
    if (!/test/i.test(new URL(url!).pathname)) throw new Error('The database name must contain "test"');
    db = new Kysely({
      dialect: new PostgresDialect({ pool: new pg.Pool({ connectionString: url, max: 10 }) }),
    });
    store = createPaymentClaimsStore(db);
    await sql`INSERT INTO village (district_id, name, latitude, longitude)
      VALUES ((SELECT min(id) FROM district), 'Claim village', 22.5, 75.7) ON CONFLICT DO NOTHING`.execute(
      db,
    );
    staffId = Number(
      (
        await one(sql`INSERT INTO app_user (full_name, phone, role, password_hash)
          VALUES ('Claim staff', ${`79${run}1`}, 'staff', 'x') RETURNING id`)
      ).id,
    );
  });

  afterAll(async () => {
    await db?.destroy();
  });

  it('changes the khata only when the office accepts', async () => {
    const farmer = await billedFarmer(1);
    const first = await submit(farmer, '400', ref(1));
    expect(await store.findDue(farmer)).toEqual({
      balanceDue: '1000.00',
      pending: '400.00',
      payable: '600.00',
    });

    expect((await store.reject(first, 'No such transfer', staffId)).outcome).toBe('rejected');
    expect(await store.findDue(farmer)).toMatchObject({ balanceDue: '1000.00', payable: '1000.00' });
    expect(await store.find(first)).toMatchObject({ status: 'rejected', rejectReason: 'No such transfer' });

    const second = await submit(farmer, '1000', ref(2));
    expect((await store.accept(second, staffId)).outcome).toBe('accepted');
    expect(await store.findDue(farmer)).toEqual({ balanceDue: '0.00', pending: '0.00', payable: '0.00' });
  });

  it('adds one payment when two office users accept at once', async () => {
    const farmer = await billedFarmer(2);
    const id = await submit(farmer, '300', ref(3));
    const results = await Promise.all([store.accept(id, staffId), store.accept(id, staffId)]);
    expect(results.map((result) => result.outcome).sort()).toEqual(['accepted', 'reviewed']);
    expect((await store.findDue(farmer)).balanceDue).toBe('700.00');
    expect((await store.reject(id, 'Changed my mind', staffId)).outcome).toBe('reviewed');
  });

  it('never takes the same reference twice: reported, rejected, or recorded by the office', async () => {
    const farmer = await billedFarmer(3);
    const other = await billedFarmer(4);
    const id = await submit(farmer, '100', ref(4));
    const again = () => store.submit(other, { amount: '100', reference: ref(4) }).catch(codeOf);
    expect(await again()).toBe('REFERENCE_USED');
    await store.reject(id, 'No such transfer', staffId);
    expect(await again()).toBe('REFERENCE_USED');

    const payments = createPaymentQueries(db);
    const typed = `test ${run} 5`;
    await payments.create({ farmerId: other, amount: '50', method: 'upi', reference: typed }, staffId);
    expect(await store.submit(farmer, { amount: '50', reference: ref(5) })).toEqual({ outcome: 'used' });
  });

  it('links a claim to the payment the office already recorded, and never takes it off twice', async () => {
    const farmer = await billedFarmer(6);
    const payments = createPaymentQueries(db);
    const waiting = await submit(farmer, '60', ref(6));
    const typed = `test ${run} 6`;
    const paid = await payments.create(
      { farmerId: farmer, amount: '60', method: 'upi', reference: typed },
      staffId,
    );
    const due = { balanceDue: '940.00', pending: '0.00', payable: '940.00' };
    expect(await store.findDue(farmer)).toEqual(due);
    expect(await store.accept(waiting, staffId)).toEqual({
      outcome: 'accepted',
      farmerId: farmer,
      paymentId: paid.id,
      added: false,
    });
    expect(await store.findDue(farmer)).toEqual(due);
  });

  it('tells the office what is recorded when the amount or farmer differs, so it can reject the claim', async () => {
    const farmer = await billedFarmer(7);
    const other = await billedFarmer(8);
    const payments = createPaymentQueries(db);
    const wrongAmount = await submit(farmer, '60', `${ref(9)}A`);
    const wrongFarmer = await submit(farmer, '70', `${ref(9)}B`);
    await payments.create(
      { farmerId: farmer, amount: '50', method: 'upi', reference: `${ref(9)}A` },
      staffId,
    );
    await payments.create({ farmerId: other, amount: '70', method: 'upi', reference: `${ref(9)}B` }, staffId);
    // The first transfer is in this farmer's khata, so only the second still waits.
    expect(await store.findDue(farmer)).toEqual({
      balanceDue: '950.00',
      pending: '70.00',
      payable: '880.00',
    });
    expect(await store.accept(wrongAmount, staffId)).toMatchObject({
      outcome: 'recorded_differently',
      amount: '50.00',
    });
    expect(await store.accept(wrongFarmer, staffId)).toMatchObject({ outcome: 'recorded_differently' });
    expect(await store.find(wrongAmount)).toMatchObject({ status: 'pending' });
    expect((await store.reject(wrongAmount, 'Recorded as 50', staffId)).outcome).toBe('rejected');
  });

  it('does not let two taps report more than is owed', async () => {
    const farmer = await billedFarmer(5);
    const results = await Promise.all(
      [7, 8].map((n) => store.submit(farmer, { amount: '1000', reference: ref(n) })),
    );
    expect(results.map((result) => result.outcome).sort()).toEqual(['saved', 'too_much']);
  });
});
