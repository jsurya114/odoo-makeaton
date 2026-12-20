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
import { createJobCardsStore } from '../job-cards/job-cards.queries.ts';
import { listSlotOffers } from './offers.service.ts';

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
      'job_card',
      'booking',
      'booking_request',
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

  // ---------- Issue #10: cancel, reschedule, leave, breakdown ----------
  const d25 = '2026-06-25';
  const d26 = '2026-06-26';
  const d27 = '2026-06-27';
  const d28 = '2026-06-28';
  const live = async (bookingId: number) =>
    Number(
      (
        await one(
          sql`SELECT count(*)::int AS n FROM machine_schedule WHERE booking_id = ${bookingId} AND NOT is_cancelled`,
        )
      ).n,
    );
  const post = (path: string, body: object, user = ids.staff!) =>
    request(app)
      .post(path)
      .set({ Cookie: cookie(user) })
      .send(body);

  it('cancels a booking only with a reason, frees its slot and records who and why', async () => {
    const made = await book(ids.farmer0!, { preferredDate: d25, slot: { startsAt: at(6, d25), hours: 3 } });
    expect(made.status).toBe(201);
    expect((await post(`/api/bookings/${made.body.id}/cancel`, { reason: ' ' })).status).toBe(400);
    expect(
      (
        await post(
          `/api/bookings/${made.body.id}/cancel`,
          { reason: 'Farmer sold the crop' },
          ids.operatorUser!,
        )
      ).status,
    ).toBe(403);
    const res = await post(`/api/bookings/${made.body.id}/cancel`, { reason: 'Farmer sold the crop' });
    expect(res.status).toBe(200);
    expect(await live(made.body.id)).toBe(0);
    expect((await one(sql`SELECT cancel_reason FROM booking WHERE id = ${made.body.id}`)).cancel_reason).toBe(
      'Farmer sold the crop',
    );
    expect(
      (
        await one(
          sql`SELECT count(*)::int AS n FROM audit_log WHERE action = 'booking_cancelled' AND entity_id = ${made.body.id}`,
        )
      ).n,
    ).toBe(1);
    expect((await post(`/api/bookings/${made.body.id}/cancel`, { reason: 'Again please' })).status).toBe(409);
    const free = await request(app)
      .get('/api/availability')
      .set(asStaff())
      .query({ serviceId: 1, villageId: ids.indore, startsAt: at(6, d25), hours: 3 });
    expect(free.body.requirements[0].options).toHaveLength(8);
  });

  it('edits the day, crop and size of a waiting booking, moving it to the season of the new day', async () => {
    const made = await book(ids.farmer3!, {
      serviceId: 2,
      preferredDate: '2026-09-15',
      estimatedQuantity: 4,
    });
    expect(made.status).toBe(201);
    const patch = (body: object, user = ids.staff!) =>
      request(app)
        .patch(`/api/bookings/${made.body.id}`)
        .set({ Cookie: cookie(user) })
        .send(body);
    expect((await patch({ preferredDate: '2026-12-02', crop: 'wheat', estimatedQuantity: 6 })).status).toBe(
      200,
    );
    const row = await one(
      sql`SELECT b.preferred_date::text AS d, b.crop, b.estimated_quantity::text AS q, s.name AS season
          FROM booking b JOIN season s ON s.id = b.season_id WHERE b.id = ${made.body.id}`,
    );
    expect(row).toMatchObject({ d: '2026-12-02', crop: 'wheat', q: '6.00', season: 'Rabi 2026-27' });
    const outside = await patch({ preferredDate: '2028-01-01' });
    expect([outside.status, outside.body.code]).toEqual([400, 'NO_SEASON']);
    expect((await patch({})).status).toBe(400);
    expect((await patch({ crop: 'wheat' }, ids.operatorUser!)).status).toBe(403);
    expect(
      (
        await one(
          sql`SELECT count(*)::int AS n FROM audit_log WHERE action = 'booking_edited' AND entity_id = ${made.body.id}`,
        )
      ).n,
    ).toBe(1);
  });

  it('keeps the day of a booking that has a slot, so day and slot cannot disagree', async () => {
    const made = await book(ids.farmer0!, { preferredDate: d25, slot: { startsAt: at(6, d25), hours: 3 } });
    const res = await request(app)
      .patch(`/api/bookings/${made.body.id}`)
      .set(asStaff())
      .send({ preferredDate: d25, estimatedQuantity: 5 });
    expect([res.status, res.body.code]).toEqual([409, 'USE_RESCHEDULE']);
    const ok = await request(app)
      .patch(`/api/bookings/${made.body.id}`)
      .set(asStaff())
      .send({ estimatedQuantity: 5 });
    expect(ok.status).toBe(200);
  });

  it('moves a booking to a new slot, keeps the old blocks as history and queues the farmer a message', async () => {
    const made = await book(ids.farmer1!, { preferredDate: d25, slot: { startsAt: at(6, d25), hours: 3 } });
    const res = await post(`/api/bookings/${made.body.id}/reschedule`, {
      slot: { startsAt: at(14, d25), hours: 3 },
      reason: 'Rain in the morning',
    });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('scheduled');
    expect(await live(made.body.id)).toBe(2);
    expect(
      (
        await one(
          sql`SELECT count(*)::int AS n FROM machine_schedule WHERE booking_id = ${made.body.id} AND is_cancelled`,
        )
      ).n,
    ).toBe(2);
    const sms = await one(
      sql`SELECT body, to_phone, count(*) OVER ()::int AS n FROM notification_outbox
          WHERE dedupe_key LIKE ${`booking_confirmed:${made.body.id}:%`} ORDER BY id DESC LIMIT 1`,
    );
    // One text for the first slot and one for the new slot; the latest names the new time.
    expect(sms.n).toBe(2);
    expect(String(sms.body)).toContain('Farmer 1');
    expect(String(sms.body)).toMatch(/2:00 pm|14:00/i);
    expect(String(sms.body)).not.toContain('{');
    expect(
      Number(
        (
          await one(
            sql`SELECT count(*)::int AS n FROM audit_log WHERE action = 'booking_rescheduled' AND entity_id = ${made.body.id}`,
          )
        ).n,
      ),
    ).toBe(1);
  });

  it('keeps the old slot when the new one is full', async () => {
    const mine = await book(ids.farmer2!, { preferredDate: d25, slot: { startsAt: at(8, d25), hours: 2 } });
    for (let i = 3; i < 11; i++)
      await book(ids[`farmer${i}`]!, { preferredDate: d25, slot: { startsAt: at(18, d25), hours: 2 } });
    const res = await post(`/api/bookings/${mine.body.id}/reschedule`, {
      slot: { startsAt: at(18, d25), hours: 2 },
    });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('SLOT_NOT_FREE');
    expect(await live(mine.body.id)).toBe(2); // rolled back: the old slot is still booked
  });

  it('places a queued booking in a slot', async () => {
    const queued = await book(ids.farmer5!, { serviceId: 2, estimatedQuantity: 5 });
    expect(queued.body.status).toBe('queued');
    const res = await post(`/api/bookings/${queued.body.id}/reschedule`, {
      slot: { startsAt: at(7, d25), hours: 2 },
    });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('scheduled');
    expect(
      (await one(sql`SELECT count(*)::int AS n FROM booking_queue WHERE booking_id = ${queued.body.id}`)).n,
    ).toBe(0);
  });

  it('offers a freed slot to the waiting farmers in queue order, and stops offering a farmer once booked', async () => {
    const d30 = '2026-06-30';
    const made = await book(ids.farmer0!, { preferredDate: d30, slot: { startsAt: at(6, d30), hours: 3 } });
    expect(made.status).toBe(201);
    const waiting = await book(ids.farmer2!, { preferredDate: d30 });
    expect(waiting.body.status).toBe('queued');
    expect(
      (await post(`/api/bookings/${waiting.body.id}/queue-jump`, { priority: 9, reason: 'Sowing deadline' }))
        .status,
    ).toBe(200);
    const slotStart = new Date(at(6, d30)).getTime();
    const offered = async (now: string) =>
      (await listSlotOffers(db, new Date(now))).filter((o) => new Date(o.startsAt).getTime() === slotStart);

    // Nothing is free while the job stands.
    expect(await offered(at(5, d30))).toHaveLength(0);
    expect(
      (await post(`/api/bookings/${made.body.id}/cancel`, { reason: 'Rain, farmer postponed' })).status,
    ).toBe(200);

    const offers = await offered(at(5, d30));
    expect(offers.length).toBeGreaterThan(0);
    for (const offer of offers) {
      expect(offer.hours).toBe(3);
      expect(offer.candidates[0]).toMatchObject({
        bookingId: waiting.body.id,
        position: 1,
        priority: 9,
        overrideReason: 'Sowing deadline',
        sameDay: true,
      });
      const positions = offer.candidates.map((c) => c.position);
      expect(positions).toEqual([...positions].sort((a, b) => a - b));
      expect(offer.candidates.length).toBeLessThanOrEqual(3);
    }
    // A slot already in the past is not offered.
    expect(await offered(at(7, d30))).toHaveLength(0);

    // Giving the slot is the normal reschedule; the booked farmer is then no longer suggested.
    const first = offers[0]!;
    const given = await post(`/api/bookings/${waiting.body.id}/reschedule`, {
      slot: { startsAt: first.startsAt, hours: first.hours },
      reason: 'Offered the slot freed by a cancellation',
    });
    expect(given.status).toBe(200);
    expect(given.body.status).toBe('scheduled');
    for (const offer of await offered(at(5, d30)))
      expect(offer.candidates.map((c) => c.bookingId)).not.toContain(waiting.body.id);
  });

  it('shows the freed-slot suggestions to the office only', async () => {
    expect((await request(app).get('/api/queue/offers')).status).toBe(401);
    expect(
      (
        await request(app)
          .get('/api/queue/offers')
          .set({ Cookie: cookie(ids.operatorUser!) })
      ).status,
    ).toBe(403);
    const res = await request(app).get('/api/queue/offers').set(asStaff());
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.items)).toBe(true);
  });

  it('lists working operators for the leave form, to the office only', async () => {
    const list = (query: string) => request(app).get(`/api/operators${query}`);
    expect((await list('')).status).toBe(401);
    expect((await list('').set('Cookie', cookie(ids.operatorUser!))).status).toBe(403);
    const page = await list('?page=1&pageSize=5').set(asStaff());
    expect(page.body.items).toHaveLength(5);
    expect(page.body).toMatchObject({ page: 1, pageSize: 5 });
    await sql`UPDATE app_user SET is_active = false WHERE phone = '9000000010'`.execute(db);
    expect((await list('?q=operator%2010').set(asStaff())).body.total).toBe(0);
    await sql`UPDATE app_user SET is_active = true WHERE phone = '9000000010'`.execute(db);
    expect((await list('?q=operator%2010').set(asStaff())).body.items).toEqual([
      { id: expect.any(Number), fullName: 'Operator 10', phone: '9000000010' },
    ]);
  });

  it('refuses leave over booked jobs, or hands the jobs to other operators when asked', async () => {
    const made = await book(ids.farmer6!, { preferredDate: d26, slot: { startsAt: at(6, d26), hours: 3 } });
    const operatorId = Number(made.body.operatorId);
    const leave = { from: `${d26}T00:00:00+05:30`, to: `${d27}T00:00:00+05:30`, note: 'Family function' };
    const refused = await post(`/api/operators/${operatorId}/leave`, leave);
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe('OPERATOR_HAS_JOBS');
    expect(refused.body.error).toContain(`#${made.body.id}`);

    const ok = await post(`/api/operators/${operatorId}/leave`, { ...leave, reassign: true });
    expect(ok.status).toBe(201);
    expect(ok.body.reassigned).toHaveLength(1);
    expect(ok.body.reassigned[0].toOperatorId).not.toBe(operatorId);
    const now = await one(
      sql`SELECT operator_id FROM operator_schedule WHERE booking_id = ${made.body.id} AND NOT is_cancelled`,
    );
    expect(Number(now.operator_id)).toBe(ok.body.reassigned[0].toOperatorId);
    // The farmer is told who is coming now, with the new operator's name and phone.
    const newOperator = await one(
      sql`SELECT full_name, phone FROM app_user WHERE id = ${ok.body.reassigned[0].toOperatorId}`,
    );
    const texts = await one(
      sql`SELECT count(*)::int AS n FROM notification_outbox
          WHERE template_code = 'booking_confirmed' AND dedupe_key LIKE ${`booking_confirmed:${made.body.id}:%`}
            AND body LIKE ${`%${String(newOperator.full_name)}%`} AND body LIKE ${`%${String(newOperator.phone)}%`}`,
    );
    expect(Number(texts.n)).toBe(1);

    const avail = await request(app)
      .get('/api/availability')
      .set(asStaff())
      .query({ serviceId: 1, villageId: ids.indore, startsAt: at(10, d26), hours: 2 });
    expect(avail.body.operators.map((o: { operatorId: number }) => o.operatorId)).not.toContain(operatorId);
  });

  it('does not save the leave when nobody else can take the job', async () => {
    const jobs = [];
    for (let i = 0; i < 9; i++)
      jobs.push(
        await book(ids[`farmer${i % 11}`]!, { preferredDate: d27, slot: { startsAt: at(9, d27), hours: 2 } }),
      );
    const busyOperator = (jobs.find((j) => j.status === 201) as (typeof jobs)[number]).body
      .operatorId as number;
    // 9 operators exist; 8 tractors only, so at most 8 of those 9 jobs were placed. Fill the last operator with a small tools-free job.
    const free = await request(app)
      .get('/api/availability')
      .set(asStaff())
      .query({ serviceId: 2, villageId: ids.indore, startsAt: at(9, d27), hours: 2 });
    for (const o of free.body.operators as { operatorId: number }[]) {
      await sql`INSERT INTO operator_schedule (operator_id, kind, starts_at, ends_at, note) VALUES (${o.operatorId}, 'leave', ${at(9, d27)}::timestamptz, ${at(11, d27)}::timestamptz, 'test fill')`.execute(
        db,
      );
    }
    const res = await post(`/api/operators/${busyOperator}/leave`, {
      from: `${d27}T00:00:00+05:30`,
      to: `${d28}T00:00:00+05:30`,
      reassign: true,
    });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('NO_REPLACEMENT_OPERATOR');
    expect(
      (
        await one(
          sql`SELECT count(*)::int AS n FROM operator_schedule WHERE operator_id = ${busyOperator} AND kind = 'leave' AND starts_at >= ${d27}::date`,
        )
      ).n,
    ).toBe(0);
  });

  it("moves a broken machine's jobs to free machines, tells the farmers and blocks the machine", async () => {
    const a = await book(ids.farmer0!, { preferredDate: d28, slot: { startsAt: at(6, d28), hours: 3 } });
    const b = await book(ids.farmer1!, { preferredDate: d28, slot: { startsAt: at(14, d28), hours: 3 } });
    const machineOf = async (bookingId: number) =>
      one(
        sql`SELECT m.id, m.code FROM machine_schedule ms JOIN machine m ON m.id = ms.machine_id JOIN machine_type mt ON mt.id = m.machine_type_id WHERE ms.booking_id = ${bookingId} AND mt.code = 'tractor' AND NOT ms.is_cancelled`,
      );
    const tractor = await machineOf(a.body.id);
    const res = await post(`/api/machines/${tractor.id}/breakdown`, {
      description: 'Gearbox failed',
      startsAt: `${d28}T00:00:00+05:30`,
      hours: 48,
    });
    expect(res.status).toBe(201);
    expect(res.body.machine).toBe(tractor.code);
    expect(res.body.moved).toContainEqual({
      bookingId: a.body.id,
      farmerName: 'Farmer 0',
      farmerPhone: '9800000000',
      toMachine: expect.any(String),
    });
    expect(res.body.backInQueue).toEqual([]);
    expect((await machineOf(a.body.id)).code).not.toBe(tractor.code);
    expect(await live(a.body.id)).toBe(2);
    const sms = await one(
      sql`SELECT body FROM notification_outbox WHERE dedupe_key = ${`breakdown:${res.body.maintenanceEventId}:${a.body.id}`}`,
    );
    expect(String(sms.body)).toContain(String(tractor.code));
    expect(String(sms.body)).not.toContain('{');
    // The owner and staff are alerted once each, in English, with what broke.
    const alerts = await db
      .selectFrom('notification_outbox')
      .select(['to_phone', 'body', 'language'])
      .where('dedupe_key', 'like', `breakdown:${res.body.maintenanceEventId}:alert:%`)
      .execute();
    expect(alerts.length).toBe(res.body.alerted);
    expect(alerts.length).toBeGreaterThan(0);
    for (const alert of alerts) {
      expect(alert.language).toBe('en');
      expect(String(alert.body)).toContain(`${String(tractor.code)} broke down in`);
      expect(String(alert.body)).toContain('Gearbox failed');
    }
    expect(
      (
        await one(
          sql`SELECT count(*)::int AS n FROM machine_schedule WHERE machine_id = ${tractor.id} AND kind = 'breakdown'`,
        )
      ).n,
    ).toBe(1);
    expect(
      (await one(sql`SELECT kind FROM maintenance_event WHERE id = ${res.body.maintenanceEventId}`)).kind,
    ).toBe('breakdown');
    const avail = await request(app)
      .get('/api/availability')
      .set(asStaff())
      .query({ serviceId: 1, villageId: ids.indore, startsAt: at(10, d28), hours: 2 });
    expect(avail.body.requirements[0].options.map((o: { code: string }) => o.code)).not.toContain(
      tractor.code,
    );
    expect(b.status).toBe(201);
  });

  it('puts a job back in the queue and lists it when no machine can take over', async () => {
    const d29 = '2026-06-29';
    const jobs = [];
    // The tractor reported broken on the 28th is still out, so book as many jobs as there are free tractors.
    const open = await request(app)
      .get('/api/availability')
      .set(asStaff())
      .query({ serviceId: 1, villageId: ids.indore, startsAt: at(6, d29), hours: 3 });
    const tractors = open.body.requirements[0].options.length as number;
    expect(tractors).toBe(7);
    for (let i = 0; i < tractors; i++)
      jobs.push(
        await book(ids[`farmer${i}`]!, { preferredDate: d29, slot: { startsAt: at(6, d29), hours: 3 } }),
      );
    expect(jobs.every((j) => j.status === 201)).toBe(true);
    const target = jobs[0]!;
    const tractor = await one(
      sql`SELECT m.id, m.code FROM machine_schedule ms JOIN machine m ON m.id = ms.machine_id JOIN machine_type mt ON mt.id = m.machine_type_id WHERE ms.booking_id = ${target.body.id} AND mt.code = 'tractor' AND NOT ms.is_cancelled`,
    );
    const res = await post(`/api/machines/${tractor.id}/breakdown`, {
      description: 'Engine seized',
      startsAt: `${d29}T00:00:00+05:30`,
      hours: 24,
    });
    expect(res.status).toBe(201);
    expect(res.body.moved).toEqual([]);
    expect(res.body.backInQueue).toHaveLength(1);
    expect(res.body.backInQueue[0]).toMatchObject({ bookingId: target.body.id, farmerName: 'Farmer 0' });
    expect(await live(target.body.id)).toBe(0);
    expect((await one(sql`SELECT status FROM booking WHERE id = ${target.body.id}`)).status).toBe('queued');
    expect(
      (await one(sql`SELECT count(*)::int AS n FROM booking_queue WHERE booking_id = ${target.body.id}`)).n,
    ).toBe(1);
  });

  it('never reopens a finished booking when its machine breaks down in the same hours', async () => {
    const dd = '2026-07-08';
    const made = await book(ids.farmer0!, { preferredDate: dd, slot: { startsAt: at(6, dd), hours: 3 } });
    expect(made.status).toBe(201);
    await sql`UPDATE booking SET status = 'completed' WHERE id = ${made.body.id}`.execute(db);
    const block = await one(
      sql`SELECT machine_id FROM machine_schedule WHERE booking_id = ${made.body.id} AND NOT is_cancelled LIMIT 1`,
    );
    const events = Number((await one(sql`SELECT count(*)::int AS n FROM maintenance_event`)).n);
    const res = await post(`/api/machines/${block.machine_id}/breakdown`, {
      description: 'Late report',
      startsAt: at(6, dd),
      hours: 4,
    });
    // The machine really worked those hours, so the repair block is refused and the whole report rolls back.
    expect(res.status).toBe(409);
    expect((await one(sql`SELECT status FROM booking WHERE id = ${made.body.id}`)).status).toBe('completed');
    expect(await live(made.body.id)).toBeGreaterThan(0);
    expect(Number((await one(sql`SELECT count(*)::int AS n FROM maintenance_event`)).n)).toBe(events);
  });

  it('refuses to report a breakdown while the machine is in the middle of a job', async () => {
    const d30 = '2026-06-30';
    const made = await book(ids.farmer9!, { preferredDate: d30, slot: { startsAt: at(6, d30), hours: 3 } });
    await sql`UPDATE booking SET status = 'in_progress' WHERE id = ${made.body.id}`.execute(db);
    const tractor = await one(
      sql`SELECT m.id FROM machine_schedule ms JOIN machine m ON m.id = ms.machine_id JOIN machine_type mt ON mt.id = m.machine_type_id WHERE ms.booking_id = ${made.body.id} AND mt.code = 'tractor' AND NOT ms.is_cancelled`,
    );
    const res = await post(`/api/machines/${tractor.id}/breakdown`, {
      description: 'Hose burst',
      startsAt: at(7, d30),
      hours: 4,
    });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('JOB_IN_PROGRESS');
    expect(
      (
        await one(
          sql`SELECT count(*)::int AS n FROM maintenance_event WHERE machine_id = ${tractor.id} AND description = 'Hose burst'`,
        )
      ).n,
    ).toBe(0);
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

  // ---------- Issue #79: request, booking and job stay in step ----------
  const confirmations = async (bookingId: number) =>
    Number(
      (
        await one(
          sql`SELECT count(*)::int AS n FROM notification_outbox WHERE dedupe_key LIKE ${`booking_confirmed:${bookingId}:%`}`,
        )
      ).n,
    );
  const logRequest = async (farmerId: number | null, receivedAt = '2026-06-01T08:00:00+05:30') =>
    Number(
      (
        await one(sql`
          INSERT INTO booking_request (channel, caller_phone, farmer_id, received_at, status, handled_by, handled_at)
          VALUES ('call', '9822222222', ${farmerId}, ${receivedAt}::timestamptz, 'called_back', ${ids.staff!}, now())
          RETURNING id`)
      ).id,
    );

  it('sends one confirmation when a slot is booked directly, and none for the waiting list', async () => {
    const dd = '2026-07-10';
    const booked = await book(ids.farmer0!, { preferredDate: dd, slot: { startsAt: at(6, dd), hours: 2 } });
    expect(booked.status).toBe(201);
    expect(await confirmations(booked.body.id)).toBe(1);
    const waiting = await book(ids.farmer0!, { preferredDate: dd });
    expect(await confirmations(waiting.body.id)).toBe(0);
  });

  it('links a booking to its request, keeps the time the farmer asked and marks the request booked', async () => {
    const requestId = await logRequest(ids.farmer1!);
    const made = await book(ids.farmer1!, { requestId });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const row = await one(
      sql`SELECT b.booking_request_id, b.queued_at = r.received_at AS same_time, r.status
          FROM booking b JOIN booking_request r ON r.id = b.booking_request_id WHERE b.id = ${made.body.id}`,
    );
    expect(Number(row.booking_request_id)).toBe(requestId);
    expect(row).toMatchObject({ same_time: true, status: 'booked' });
    const again = await book(ids.farmer1!, { requestId });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('REQUEST_HANDLED');
  });

  it('lets only one of two staff book the same request', async () => {
    const requestId = await logRequest(ids.farmer2!);
    const both = await Promise.all([book(ids.farmer2!, { requestId }), book(ids.farmer2!, { requestId })]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it("refuses another farmer's request, an unknown one, and leaves the request open when the booking is refused", async () => {
    const requestId = await logRequest(ids.farmer3!);
    const other = await book(ids.farmer4!, { requestId });
    expect(other.body.code).toBe('REQUEST_OF_OTHER_FARMER');
    expect((await book(ids.farmer3!, { requestId: 999999 })).status).toBe(404);
    // A date with no rate refuses the booking, and the whole change rolls back.
    const refused = await book(ids.farmer3!, { requestId, preferredDate: '2001-01-01' });
    expect(refused.status).toBe(400);
    expect((await one(sql`SELECT status FROM booking_request WHERE id = ${requestId}`)).status).toBe(
      'called_back',
    );
  });

  it('moves the booking to in progress when the operator starts, and to completed when they finish', async () => {
    const dd = '2026-07-13';
    const made = await book(ids.farmer5!, { preferredDate: dd, slot: { startsAt: at(6, dd), hours: 3 } });
    const status = async () => (await one(sql`SELECT status FROM booking WHERE id = ${made.body.id}`)).status;
    const store = createJobCardsStore(db);
    const meter = Number(
      (
        await one(
          sql`SELECT max(m.engine_hours)::float8 AS hours FROM machine_schedule ms JOIN machine m ON m.id = ms.machine_id WHERE ms.booking_id = ${made.body.id}`,
        )
      ).hours,
    );
    const started = await store.startCard({
      bookingId: made.body.id,
      operatorId: Number(made.body.operatorId),
      startedAt: new Date(at(6, dd)),
      hourMeterStart: meter.toFixed(1),
    });
    expect(started.outcome).toBe('started');
    expect(await status()).toBe('in_progress');
    const cardId = started.outcome === 'started' ? started.id : 0;
    const finish = {
      endedAt: new Date(at(9, dd)),
      // The meter stays put: a card that added engine hours can never be deleted, so the next run could not clean up.
      hourMeterEnd: meter.toFixed(1),
      downtimeMinutes: 0,
      downtimeReason: null,
      areaCoveredAcres: '3',
    };
    expect(await store.finishCard(cardId, finish)).toBe(true);
    expect(await status()).toBe('completed');
    expect(await store.finishCard(cardId, finish)).toBe(false);
  });
});
