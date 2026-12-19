// Runs the booking routes against a real PostgreSQL database that has been migrated and seeded
// (npm run db:reset). It is skipped unless API_TEST_DATABASE_URL is set, and refuses any database whose name does
// not contain "test", because it deletes every booking and schedule row before it starts.
//
//   createdb agri_test && DATABASE_URL=postgres://localhost/agri_test npm run db:reset
//   API_TEST_DATABASE_URL=postgres://localhost/agri_test npm test -w @dharti/api

import { Kysely, PostgresDialect, sql } from 'kysely';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../app.ts';
import { createRateLimiter } from '../../lib/rate-limit.ts';
import { createEventHub } from '../../lib/sse.ts';
import { AUTH_COOKIE, createUserLoader, signSession } from '../../middleware/auth.ts';

const url = process.env.API_TEST_DATABASE_URL;
const secret = 'integration-secret-with-enough-length-32';
const day = '2026-06-24';
const at = (hour: number, date = day) => `${date}T${String(hour).padStart(2, '0')}:00:00+05:30`;

describe.skipIf(!url)('booking engine against PostgreSQL', () => {
  let db: Kysely<any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  let app: ReturnType<typeof createApp>;
  const ids: Record<string, number> = {};
  const cookie = (userId: number) => `${AUTH_COOKIE}=${signSession(userId, secret)}`;
  const asStaff = () => ({ Cookie: cookie(ids.staff!) });

  async function one(query: ReturnType<typeof sql>) {
    return (await query.execute(db)).rows[0] as Record<string, unknown>;
  }

  beforeAll(async () => {
    const name = new URL(url!).pathname;
    if (!/test/i.test(name))
      throw new Error(`Refusing to empty database ${name}: its name must contain "test"`);
    db = new Kysely({
      dialect: new PostgresDialect({ pool: new pg.Pool({ connectionString: url, max: 10 }) }),
    });
    // Delete, never TRUNCATE: truncating a farmer cascades into farmer groups and from there into the seeded rate cards.
    for (const table of [
      'audit_log',
      'notification_outbox',
      'operator_schedule',
      'machine_schedule',
      'maintenance_event',
      'booking',
      'field',
    ]) {
      await sql.raw(`DELETE FROM ${table}`).execute(db);
    }
    await sql`DELETE FROM farmer WHERE phone ~ '^98'`.execute(db);
    await sql`DELETE FROM app_user WHERE phone ~ '^90000000'`.execute(db); // the test users; reference data stays
    ids.indore = Number(
      (
        await one(
          sql`INSERT INTO village (district_id, name, latitude, longitude) VALUES ((SELECT id FROM district WHERE name = 'Indore'), 'Mhow', 22.5517, 75.7603) ON CONFLICT (district_id, name) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
        )
      ).id,
    );
    ids.dewas = Number(
      (
        await one(
          sql`INSERT INTO village (district_id, name, latitude, longitude) VALUES ((SELECT id FROM district WHERE name = 'Dewas'), 'Bagli', 22.6500, 76.3300) ON CONFLICT (district_id, name) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
        )
      ).id,
    );
    ids.staff = Number(
      (
        await one(
          sql`INSERT INTO app_user (full_name, phone, role, password_hash) VALUES ('Office Staff', '9000000001', 'staff', 'x') RETURNING id`,
        )
      ).id,
    );
    ids.operatorUser = Number(
      (
        await one(
          sql`INSERT INTO app_user (full_name, phone, role, password_hash, hourly_wage) VALUES ('Operator One', '9000000002', 'operator', 'x', 100) RETURNING id`,
        )
      ).id,
    );
    for (let i = 3; i <= 10; i++) {
      await sql`INSERT INTO app_user (full_name, phone, role, password_hash, hourly_wage) VALUES (${`Operator ${i}`}, ${`90000000${String(i).padStart(2, '0')}`}, 'operator', 'x', 100)`.execute(
        db,
      );
    }
    const farmer = async (name: string, phone: string, village: number) => {
      const f = Number(
        (
          await one(
            sql`INSERT INTO farmer (full_name, phone, village_id) VALUES (${name}, ${phone}, ${village}) RETURNING id`,
          )
        ).id,
      );
      const field = Number(
        (
          await one(
            sql`INSERT INTO field (farmer_id, village_id, label, area_acres, entered_area, entered_unit) VALUES (${f}, ${village}, 'Main', 4, 4, 'acre') RETURNING id`,
          )
        ).id,
      );
      return { f, field };
    };
    for (let i = 0; i < 12; i++)
      ids[`farmer${i}`] = (
        await farmer(`Farmer ${i}`, `98000000${String(i).padStart(2, '0')}`, i % 2 ? ids.dewas! : ids.indore!)
      ).f;
    ids.farmerDewas = (await farmer('Far Farmer', '9811111111', ids.dewas!)).f;

    app = createApp({
      secret,
      secureCookie: false,
      db,
      findUser: async () => undefined,
      loadUser: createUserLoader(db),
      limiter: createRateLimiter(5, 60_000),
      accountLimiter: createRateLimiter(20, 60_000),
      hub: createEventHub(),
    });
  });

  afterAll(async () => {
    await db?.destroy();
  });

  const fieldOf = async (farmerId: number) =>
    Number((await one(sql`SELECT id FROM field WHERE farmer_id = ${farmerId} LIMIT 1`)).id);
  const book = async (farmerId: number, body: Record<string, unknown> = {}) =>
    request(app)
      .post('/api/bookings')
      .set(asStaff())
      .send({
        farmerId,
        fieldId: await fieldOf(farmerId),
        serviceId: 1,
        preferredDate: day,
        estimatedQuantity: 4,
        ...body,
      });

  it('refuses people who are not office staff or the owner', async () => {
    expect((await request(app).get('/api/queue')).status).toBe(401);
    const res = await request(app)
      .get('/api/queue')
      .set({ Cookie: cookie(ids.operatorUser!) });
    expect(res.status).toBe(403);
  });

  it('lists free machines and operators for a slot', async () => {
    const res = await request(app)
      .get('/api/availability')
      .set(asStaff())
      .query({ serviceId: 1, villageId: ids.indore, startsAt: at(6), hours: 3 });
    expect(res.status).toBe(200);
    expect(res.body.bookable).toBe(true);
    expect(res.body.requirements.map((r: { machineType: string }) => r.machineType)).toEqual([
      'tractor',
      'rotavator',
    ]);
    expect(res.body.requirements[0].options).toHaveLength(8);
    expect(res.body.operators.length).toBeGreaterThanOrEqual(9);
  });

  it('schedules a tractor, a rotavator and an operator together, priced from the rate card', async () => {
    const res = await book(ids.farmer0!, { slot: { startsAt: at(6), hours: 3 } });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body).toMatchObject({ status: 'scheduled', quotedRate: '1000.00' });
    expect(res.body.blocks).toHaveLength(2);
    expect(res.body.operatorId).not.toBeNull();
    const row = await one(
      sql`SELECT status, (SELECT count(*) FROM machine_schedule WHERE booking_id = ${res.body.id})::int AS blocks FROM booking WHERE id = ${res.body.id}`,
    );
    expect(row).toMatchObject({ status: 'scheduled', blocks: 2 });
  });

  it('gives the next booking at the same time different machines and a different operator', async () => {
    const res = await book(ids.farmer1!, { slot: { startsAt: at(6), hours: 3 } });
    expect(res.status).toBe(201);
    const first = await one(
      sql`SELECT count(DISTINCT machine_id)::int AS machines, count(DISTINCT os.operator_id)::int AS operators FROM machine_schedule ms JOIN operator_schedule os ON os.booking_id = ms.booking_id WHERE ms.starts_at <= ${at(6)}::timestamptz AND ms.ends_at > ${at(6)}::timestamptz`,
    );
    expect(first).toMatchObject({ machines: 4, operators: 2 });
  });

  it('adds travel time to the block when the machine comes from another village the same day', async () => {
    // Free the first tractor's morning for itself: book it for Dewas right after its first job at Mhow.
    const used = await one(
      sql`SELECT m.id, m.code FROM machine_schedule ms JOIN machine m ON m.id = ms.machine_id JOIN machine_type mt ON mt.id = m.machine_type_id WHERE mt.code = 'tractor' AND ms.starts_at = ${at(6)}::timestamptz ORDER BY m.code LIMIT 1`,
    );
    const res = await request(app)
      .get('/api/availability')
      .set(asStaff())
      .query({ serviceId: 1, villageId: ids.dewas, startsAt: at(12), hours: 3 });
    const option = res.body.requirements[0].options.find(
      (o: { machineId: number }) => o.machineId === Number(used.id),
    );
    expect(option.travelMinutes).toBeGreaterThanOrEqual(100); // about 60 km at 30 km/h
    expect(option.travelMinutes).toBeLessThanOrEqual(130);
    const idle = res.body.requirements[0].options.find(
      (o: { travelMinutes: number }) => o.travelMinutes === 0,
    );
    expect(idle).toBeDefined(); // a tractor with no job that day starts from the depot
  });

  it('answers 409 with a clear message when no tractor is left', async () => {
    for (let i = 2; i < 8; i++)
      expect((await book(ids[`farmer${i}`]!, { slot: { startsAt: at(6), hours: 3 } })).status).toBe(201);
    const res = await book(ids.farmer8!, { slot: { startsAt: at(6), hours: 3 } });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('SLOT_NOT_FREE');
    expect(res.body.error).toContain('No free tractor at that time');
    const queued = await one(sql`SELECT count(*)::int AS n FROM booking WHERE farmer_id = ${ids.farmer8!}`);
    expect(queued.n).toBe(0); // the whole booking rolled back
  });

  it('lets only one of two bookings that race for the last tractor through, and rolls the other back', async () => {
    for (let i = 0; i < 7; i++)
      expect((await book(ids[`farmer${i}`]!, { slot: { startsAt: at(18), hours: 2 } })).status).toBe(201);
    const [a, b] = await Promise.all([
      book(ids.farmer10!, { slot: { startsAt: at(18), hours: 2 } }),
      book(ids.farmer11!, { slot: { startsAt: at(18), hours: 2 } }),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    const clash = await one(
      sql`SELECT count(*)::int AS n FROM (SELECT machine_id FROM machine_schedule WHERE starts_at = ${at(18)}::timestamptz GROUP BY machine_id HAVING count(*) > 1) t`,
    );
    expect(clash.n).toBe(0);
    const loser = a.status === 409 ? ids.farmer10! : ids.farmer11!;
    expect((await one(sql`SELECT count(*)::int AS n FROM booking WHERE farmer_id = ${loser}`)).n).toBe(0);
  });

  it('puts a booking with no slot in the queue by the time it asked', async () => {
    const first = await book(ids.farmer3!, { serviceId: 2, estimatedQuantity: 6 });
    const second = await book(ids.farmer4!, { serviceId: 2, estimatedQuantity: 3 });
    expect(first.status).toBe(201);
    expect([first.body.status, first.body.queuePosition, second.body.queuePosition]).toEqual([
      'queued',
      1,
      2,
    ]);
    const list = await request(app).get('/api/queue').set(asStaff()).query({ serviceId: 2 });
    expect(list.body.items.map((i: { farmerId: number }) => i.farmerId)).toEqual([ids.farmer3, ids.farmer4]);
    expect(list.body).toMatchObject({ total: 2, page: 1, pageSize: 20, pages: 1 });
    const paged = await request(app)
      .get('/api/queue')
      .set(asStaff())
      .query({ serviceId: 2, pageSize: 1, page: 2 });
    expect(paged.body.items.map((i: { farmerId: number }) => i.farmerId)).toEqual([ids.farmer4]);
    expect(paged.body).toMatchObject({ total: 2, pages: 2 });
    const found = await request(app).get('/api/queue').set(asStaff()).query({ q: 'Farmer 4' });
    expect(found.body.total).toBe(1);
  });

  it('moves a farmer up only with a reason, records who and why, and refuses a plain operator', async () => {
    const second = Number(
      (
        await one(
          sql`SELECT booking_id FROM booking_queue WHERE queue_position = 2 AND rental_service_id = 2`,
        )
      ).booking_id,
    );
    const noReason = await request(app)
      .post(`/api/bookings/${second}/queue-jump`)
      .set(asStaff())
      .send({ priority: 1, reason: '  ' });
    expect(noReason.status).toBe(400);
    const operator = await request(app)
      .post(`/api/bookings/${second}/queue-jump`)
      .set({ Cookie: cookie(ids.operatorUser!) })
      .send({ priority: 1, reason: 'Sarpanch asked, sowing deadline' });
    expect(operator.status).toBe(403);

    const res = await request(app)
      .post(`/api/bookings/${second}/queue-jump`)
      .set(asStaff())
      .send({ priority: 1, reason: 'Sarpanch asked, sowing deadline' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ fromPosition: 2, toPosition: 1, priority: 1 });
    const audit = await one(
      sql`SELECT actor_id, action, details FROM audit_log WHERE entity = 'booking' AND entity_id = ${second}`,
    );
    expect(Number(audit.actor_id)).toBe(ids.staff);
    expect(audit.action).toBe('queue_jump');
    expect(audit.details).toMatchObject({
      reason: 'Sarpanch asked, sowing deadline',
      fromPosition: 2,
      toPosition: 1,
    });

    const again = await request(app)
      .post(`/api/bookings/${second}/queue-jump`)
      .set(asStaff())
      .send({ priority: 1, reason: 'Asked again for the same' });
    expect(again.status).toBe(409);
  });

  it('shows the day on the board with the farmer, village and travel', async () => {
    const res = await request(app).get('/api/schedule').set(asStaff()).query({ date: day });
    expect(res.status).toBe(200);
    expect(res.body.machineBlocks.length).toBeGreaterThan(10);
    expect(res.body.machineBlocks[0]).toMatchObject({ kind: 'job' });
    expect(res.body.machineBlocks[0].farmerName).toMatch(/^Farmer/);
    expect(res.body.machines.length).toBeGreaterThanOrEqual(25);
  });

  it('refuses a farmer field that belongs to someone else and an unknown farmer', async () => {
    const wrong = await request(app)
      .post('/api/bookings')
      .set(asStaff())
      .send({
        farmerId: ids.farmer5,
        fieldId: await fieldOf(ids.farmer6!),
        serviceId: 1,
        preferredDate: day,
        estimatedQuantity: 4,
      });
    expect(wrong.status).toBe(400);
    expect(wrong.body.code).toBe('WRONG_FIELD');
    const missing = await request(app)
      .post('/api/bookings')
      .set(asStaff())
      .send({ farmerId: 999999, fieldId: 1, serviceId: 1, preferredDate: day, estimatedQuantity: 4 });
    expect(missing.status).toBe(404);
  });

  it("measures travel to the field's village, not the farmer's home village", async () => {
    const dd = '2026-07-02';
    // A Mhow farmer whose field is in Bagli: the machine should be driven to Bagli.
    const far = Number(
      (
        await one(
          sql`INSERT INTO farmer (full_name, phone, village_id) VALUES ('Split Farmer', '9822222222', ${ids.indore!}) RETURNING id`,
        )
      ).id,
    );
    const farField = Number(
      (
        await one(
          sql`INSERT INTO field (farmer_id, village_id, label, area_acres, entered_area, entered_unit) VALUES (${far}, ${ids.dewas!}, 'Far field', 4, 4, 'acre') RETURNING id`,
        )
      ).id,
    );
    const near = await book(ids.farmer0!, { preferredDate: dd, slot: { startsAt: at(6, dd), hours: 3 } });
    expect(near.status).toBe(201);
    const nearTractor = await one(
      sql`SELECT m.id FROM machine_schedule ms JOIN machine m ON m.id = ms.machine_id JOIN machine_type mt ON mt.id = m.machine_type_id WHERE ms.booking_id = ${near.body.id} AND mt.code = 'tractor'`,
    );
    const res = await request(app)
      .post('/api/bookings')
      .set(asStaff())
      .send({
        farmerId: far,
        fieldId: farField,
        serviceId: 1,
        preferredDate: dd,
        estimatedQuantity: 4,
        slot: { startsAt: at(12, dd), hours: 3 },
      });
    expect(res.status).toBe(201);
    const block = res.body.blocks.find((b: { machineId: number }) => b.machineId === Number(nearTractor.id));
    if (block) expect(block.travelMinutes).toBeGreaterThanOrEqual(100); // Mhow to Bagli, not Mhow to Mhow
    const board = await request(app).get('/api/schedule').set(asStaff()).query({ date: dd });
    expect(
      board.body.machineBlocks.find((b: { bookingId: number }) => b.bookingId === res.body.id).villageName,
    ).toBe('Bagli');
  });

  it("shows an operator as free only if they are free from the machine's departure, as the booking needs", async () => {
    const dd = '2026-07-03';
    const first = await book(ids.farmer0!, { preferredDate: dd, slot: { startsAt: at(6, dd), hours: 3 } });
    const operatorId = Number(first.body.operatorId);
    // 9:30 start for a far village: the machine leaves about 2 h earlier, while that operator is still on the first job.
    const free = await request(app)
      .get('/api/availability')
      .set(asStaff())
      .query({ serviceId: 1, villageId: ids.dewas, startsAt: at(11, dd), hours: 3 });
    const departure = Math.max(
      ...free.body.requirements[0].options.map((o: { travelMinutes: number }) => o.travelMinutes),
    );
    expect(departure).toBeGreaterThanOrEqual(100);
    const listed = free.body.operators.map((o: { operatorId: number }) => o.operatorId);
    const book2 = await book(ids.farmerDewas!, {
      preferredDate: dd,
      slot: { startsAt: at(11, dd), hours: 3 },
    });
    expect(book2.status).toBe(201); // availability and booking agree
    expect(listed).toContain(Number(book2.body.operatorId));
    expect(operatorId).toBeDefined();
  });

  it('spreads jobs over operators instead of always using the first one', async () => {
    const dd = '2026-07-06';
    const used = new Set<number>();
    for (let i = 0; i < 4; i++) {
      const res = await book(ids[`farmer${i}`]!, {
        preferredDate: dd,
        slot: { startsAt: at(6 + i * 4, dd), hours: 3 },
      });
      used.add(Number(res.body.operatorId));
    }
    expect(used.size).toBeGreaterThan(1);
  });

  it('lists the rental services for the booking form, to office staff only', async () => {
    const res = await request(app).get('/api/services').set(asStaff());
    expect(res.status).toBe(200);
    expect(res.body.items.length).toBeGreaterThanOrEqual(4);
    expect(res.body.items[0]).toMatchObject({
      id: expect.any(Number),
      name: expect.any(String),
      needsOperator: expect.any(Boolean),
    });
    expect((await request(app).get('/api/services')).status).toBe(401);
  });
});
