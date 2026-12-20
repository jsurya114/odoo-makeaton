// Runs the tools desk against a real PostgreSQL database that has been migrated and seeded (npm run db:reset).
// It is skipped unless API_TEST_DATABASE_URL is set, and refuses any database whose name does not contain "test".
// Each run uses new phone numbers and tool codes and leaves its rows behind.

import { Kysely, PostgresDialect, sql } from 'kysely';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../../lib/db.ts';
import { TOOL_CHECK_ITEMS } from '@dharti/shared';
import { createToolCheckoutQueries } from './tool-checkouts.queries.ts';

const allFine = TOOL_CHECK_ITEMS.map((item) => ({ item, isOk: true }));

const url = process.env.API_TEST_DATABASE_URL;

describe.skipIf(!url)('tools desk against PostgreSQL', () => {
  let db: Kysely<Database>;
  let tools: ReturnType<typeof createToolCheckoutQueries>;
  let staffId = 0;
  const run = String(Date.now()).slice(-7);

  const one = async (query: ReturnType<typeof sql>) =>
    (await query.execute(db)).rows[0] as Record<string, unknown>;

  /** A new farmer holding a new tool: out for 2 days at ₹300, due `dueHoursAgo` hours ago, ₹1,000 deposit. */
  async function lent(n: number, dueHoursAgo: number) {
    const farmer = await one(sql`INSERT INTO farmer (full_name, phone, village_id)
      VALUES ('Tool farmer', ${`7${n}${run}2`}, (SELECT min(id) FROM village)) RETURNING id`);
    const tool = await one(sql`INSERT INTO tool (code, kind, rental_service_id)
      VALUES (${`T${n}-${run}`}, 'battery_sprayer', (SELECT id FROM rental_service WHERE is_take_home LIMIT 1))
      RETURNING id`);
    const checkout = await one(sql`
      INSERT INTO tool_checkout (tool_id, farmer_id, checked_out_at, due_back_at, daily_rate, deposit_amount,
                                 condition_out, checked_out_by, deposit_method)
      VALUES (${Number(tool.id)}, ${Number(farmer.id)},
              now() - make_interval(hours => ${dueHoursAgo + 48}), now() - make_interval(hours => ${dueHoursAgo}),
              300, 1000, 'good', ${staffId}, 'cash') RETURNING id`);
    return { id: Number(checkout.id), farmerId: Number(farmer.id), code: `T${n}-${run}` };
  }
  const good = {
    conditionIn: 'good' as const,
    damageCharge: '0.00',
    inspection: allFine,
    refundMethod: 'cash' as const,
  };
  const khata = async (farmerId: number) =>
    Number(
      (await one(sql`SELECT balance_due FROM farmer_balance WHERE farmer_id = ${farmerId}`)).balance_due,
    );

  beforeAll(async () => {
    if (!/test/i.test(new URL(url!).pathname)) throw new Error('The database name must contain "test"');
    db = new Kysely({
      dialect: new PostgresDialect({ pool: new pg.Pool({ connectionString: url, max: 10 }) }),
    });
    tools = createToolCheckoutQueries(db);
    const staff = await one(sql`INSERT INTO app_user (full_name, phone, role, password_hash)
      VALUES ('Tool staff', ${`78${run}2`}, 'staff', 'x') RETURNING id`);
    staffId = Number(staff.id);
  });

  afterAll(async () => {
    await db?.destroy();
  });

  it('bills the hire and the shortfall when a sprayer comes back 3 days late and cracked', async () => {
    const { id, farmerId } = await lent(1, 70);
    const cracked = allFine.map((check) =>
      check.item === 'tank_hose' ? { ...check, isOk: false, note: 'Cracked tank' } : check,
    );
    const damage = {
      conditionIn: 'damaged' as const,
      damageNote: 'Cracked tank',
      damageCharge: '400.00',
      inspection: cracked,
      refundMethod: 'cash' as const,
    };
    const bill = await tools.returnCheckout(id, damage, staffId);

    const slip = await tools.findSettlement(id);
    expect(slip).toMatchObject({ lateDays: 3, hireDays: 2, invoiceId: bill.invoiceId, farmerId });
    // Nothing is left to hand back, so no refund method is kept.
    expect(slip!.refundMethod).toBeNull();
    expect(slip!.inspection).toContainEqual({
      stage: 'in',
      item: 'tank_hose',
      isOk: false,
      note: 'Cracked tank',
    });
    expect([slip!.lateFee, slip!.refundDue, slip!.depositRefunded].map(Number)).toEqual([900, 0, 0]);
    expect(Number(slip!.shortfallToKhata)).toBe(300);
    // ₹600 hire for the two days agreed, and the ₹300 the deposit does not cover.
    expect(await khata(farmerId)).toBe(900);
  });

  it('bills only the hire when the deposit covers the rest, and gives the rest back', async () => {
    const { id, farmerId } = await lent(2, 20);
    await tools.returnCheckout(
      id,
      { ...good, conditionIn: 'worn', refundMethod: 'upi', refundReference: 'UTR42' },
      staffId,
    );
    const slip = await tools.findSettlement(id);
    expect([slip!.lateFee, slip!.depositRefunded, slip!.shortfallToKhata].map(Number)).toEqual([300, 700, 0]);
    expect(slip).toMatchObject({ refundMethod: 'upi', refundReference: 'UTR42' });
    expect(await khata(farmerId)).toBe(600);
  });

  it('bills a tool once when two people take it back at the same time', async () => {
    const { id, farmerId } = await lent(3, -5);
    const results = await Promise.allSettled([1, 2].map(() => tools.returnCheckout(id, good, staffId)));
    expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(await khata(farmerId)).toBe(600);
  });

  it('offers a tool only while it is free and fit for work', async () => {
    const { id, code } = await lent(4, -5);
    const found = async () => (await tools.listAvailable({ q: code, page: 1, pageSize: 20 })).total;
    expect(await found()).toBe(0);
    await tools.returnCheckout(id, { ...good, conditionIn: 'worn' }, staffId);
    expect(await found()).toBe(1);
    await sql`UPDATE tool SET condition = 'damaged' WHERE code = ${code}`.execute(db);
    expect(await found()).toBe(0);
  });
});
