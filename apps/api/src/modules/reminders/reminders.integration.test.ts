// Runs reminders and the khata list against a real PostgreSQL database that has been migrated and seeded
// (npm run db:reset). It is skipped unless API_TEST_DATABASE_URL is set, and refuses any database whose name does
// not contain "test". Each run uses new phone numbers and codes and leaves its rows behind.

import { Kysely, PostgresDialect, sql } from 'kysely';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { khataListQuerySchema } from '@dharti/shared';
import type { Database } from '../../lib/db.ts';
import { createKhataQueries } from '../khata/khata.queries.ts';
import { createOutboxStore } from '../outbox/outbox.queries.ts';
import { createOutboxService } from '../outbox/outbox.service.ts';
import { createRemindersStore } from './reminders.queries.ts';
import { createRemindersService } from './reminders.service.ts';

const url = process.env.API_TEST_DATABASE_URL;

describe.skipIf(!url)('reminders against PostgreSQL', () => {
  let db: Kysely<Database>;
  let reminders: ReturnType<typeof createRemindersService>;
  let staffId = 0;
  const run = String(Date.now()).slice(-7);
  const phone = (n: number) => `7${n}${run}3`;

  const one = async (query: ReturnType<typeof sql>) =>
    (await query.execute(db)).rows[0] as Record<string, unknown>;
  const messages = async (to: string) =>
    (await sql<{ body: string }>`SELECT body FROM notification_outbox WHERE to_phone = ${to}`.execute(db))
      .rows;

  async function farmer(n: number, language: 'hi' | 'en'): Promise<number> {
    const row = await one(sql`INSERT INTO farmer (full_name, phone, village_id, preferred_language)
      VALUES ('Reminder farmer', ${phone(n)}, (SELECT min(id) FROM village), ${language}::language_code)
      RETURNING id`);
    return Number(row.id);
  }

  async function bill(farmerId: number, amount: number): Promise<void> {
    const invoice = await one(sql`INSERT INTO invoice (invoice_no, farmer_id, due_on, created_by)
      VALUES (${`REMIND/${run}/${farmerId}`}, ${farmerId}, current_date, ${staffId}) RETURNING id`);
    await sql`INSERT INTO invoice_line (invoice_id, description, quantity, unit, rate)
      VALUES (${Number(invoice.id)}, 'Work', 1, 'item', ${amount})`.execute(db);
  }

  /** A new tool with this farmer, due back so many hours ago (in the future when negative). */
  async function lend(n: number, farmerId: number, dueHoursAgo: number): Promise<number> {
    const tool = await one(sql`INSERT INTO tool (code, kind, rental_service_id)
      VALUES (${`R${n}-${run}`}, 'battery_sprayer', (SELECT min(id) FROM rental_service WHERE is_take_home))
      RETURNING id`);
    const checkout = await one(sql`
      INSERT INTO tool_checkout (tool_id, farmer_id, checked_out_at, due_back_at, daily_rate, deposit_amount,
                                 condition_out, checked_out_by, deposit_method)
      VALUES (${Number(tool.id)}, ${farmerId}, now() - interval '5 days',
              now() - make_interval(hours => ${dueHoursAgo}), 300, 1000, 'good', ${staffId}, 'cash') RETURNING id`);
    return Number(checkout.id);
  }

  beforeAll(async () => {
    if (!/test/i.test(new URL(url!).pathname)) throw new Error('The database name must contain "test"');
    db = new Kysely({
      dialect: new PostgresDialect({ pool: new pg.Pool({ connectionString: url, max: 10 }) }),
    });
    reminders = createRemindersService(
      createRemindersStore(db),
      createOutboxService(createOutboxStore(db), async () => undefined),
    );
    const staff = await one(sql`INSERT INTO app_user (full_name, phone, role, password_hash)
      VALUES ('Reminder staff', ${phone(9)}, 'staff', 'x') RETURNING id`);
    staffId = Number(staff.id);
  });

  afterAll(async () => {
    await db?.destroy();
  });

  it('leaves one dues message when two people remind the same farmer at once', async () => {
    const id = await farmer(1, 'en');
    await bill(id, 120000.5);
    const results = await Promise.all([reminders.remindDues(id), reminders.remindDues(id)]);
    expect(results.filter((result) => result.created)).toHaveLength(1);
    const sent = await messages(phone(1));
    expect(sent).toHaveLength(1);
    expect(sent[0]!.body).toContain('you owe Dharti Agri Rentals ₹1,20,000.50');
  });

  it('refuses a farmer who owes nothing, and leaves nothing in the outbox', async () => {
    const id = await farmer(2, 'hi');
    await expect(reminders.remindDues(id)).rejects.toMatchObject({ code: 'NOTHING_DUE' });
    expect(await messages(phone(2))).toHaveLength(0);
  });

  it('reminds the holder of a late tool once, in Hindi, and refuses one that is not late', async () => {
    const id = await farmer(3, 'hi');
    const late = await lend(1, id, 30);
    expect(await reminders.remindTool(late)).toEqual({ created: true });
    expect(await reminders.remindTool(late)).toEqual({ created: false });
    const sent = await messages(phone(3));
    expect(sent).toHaveLength(1);
    expect(sent[0]!.body).toContain(`R1-${run}`);
    expect(sent[0]!.body).toContain('₹300 प्रति दिन');
    expect(sent[0]!.body).toMatch(/\d{2}\/\d{2}\/\d{4}/);
    const early = await lend(2, id, -5);
    await expect(reminders.remindTool(early)).rejects.toMatchObject({ code: 'TOOL_NOT_LATE' });
  });

  it('finds a farmer who owes in the khata list, with the village', async () => {
    const id = await farmer(4, 'en');
    await bill(id, 500);
    const list = (owing: string) =>
      createKhataQueries(db).list(khataListQuerySchema.parse({ q: phone(4), owing }));
    const owing = await list('true');
    expect(owing.items).toEqual([
      expect.objectContaining({ farmerId: id, balanceDue: '500.00', villageName: expect.any(String) }),
    ]);
    expect((await list('false')).total).toBe(0);
  });
});
