// Runs the farmer portal against a real PostgreSQL database that has been migrated and seeded (npm run db:reset).
// It is skipped unless API_TEST_DATABASE_URL is set, and refuses any database whose name does not contain "test".
// Each run uses new phone numbers and leaves its rows behind, because job cards are never deleted.

import { Kysely, PostgresDialect, sql } from 'kysely';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../app.ts';
import type { Database } from '../../lib/db.ts';
import { createRateLimiter } from '../../lib/rate-limit.ts';
import { createEventHub } from '../../lib/sse.ts';
import type { PhotoStorage } from '../../lib/uploads.ts';
import { AUTH_COOKIE, createUserLoader, signSession } from '../../middleware/auth.ts';
import { createUserFinder } from '../auth/auth.queries.ts';
import { hashSecret } from '../auth/auth.service.ts';
import { createBooking } from '../bookings/bookings.service.ts';
import { createFarmersStore } from '../farmers/farmers.queries.ts';
import { createFarmersService } from '../farmers/farmers.service.ts';
import { createJobCardsStore } from '../job-cards/job-cards.queries.ts';
import { createJobCardsService } from '../job-cards/job-cards.service.ts';
import { createFarmerPortalStore } from './farmer-portal.queries.ts';
import { createFarmerPortalService } from './farmer-portal.service.ts';

const url = process.env.API_TEST_DATABASE_URL;
const secret = 'integration-secret-with-enough-length-32';
const day = '2027-01-12';
const storage: PhotoStorage = {
  save: async () => 'job-cards/x.png',
  resolve: () => null,
  remove: async () => {},
};

describe.skipIf(!url)('farmer portal against PostgreSQL', () => {
  let db: Kysely<Database>;
  let app: ReturnType<typeof createApp>;
  let villageId = 0;
  let staffId = 0;
  let operatorId = 0;
  const run = String(Date.now()).slice(-7);
  const phone = (n: number) => `8${n}${run}0`;

  const one = async (query: ReturnType<typeof sql>) =>
    (await query.execute(db)).rows[0] as Record<string, unknown>;

  const asStaff = () => `${AUTH_COOKIE}=${signSession(staffId, secret)}`;
  const signIn = (agent: ReturnType<typeof request.agent>, n: number, pin: string) =>
    agent.post('/api/auth/login').send({ phone: phone(n), secret: pin });

  /** Sends a sign-up and returns the farmer waiting for the office. */
  async function ask(n: number): Promise<number> {
    const res = await request(app)
      .post('/api/auth/farmer-signup')
      .send({ fullName: `Portal Farmer ${n}`, phone: phone(n), villageId });
    expect(res.status).toBe(202);
    const farmer = await one(sql`SELECT id FROM farmer WHERE phone = ${phone(n)}`);
    return Number(farmer.id);
  }

  async function givePin(farmerId: number, pin: string) {
    const res = await request(app)
      .post(`/api/farmers/${farmerId}/access`)
      .set('Cookie', asStaff())
      .send({ pin });
    expect(res.status).toBe(200);
  }

  /** A farmer the office has checked, signed in, with one field. */
  async function signUp(n: number) {
    const farmerId = await ask(n);
    await givePin(farmerId, '246810');
    const agent = request.agent(app);
    expect((await signIn(agent, n, '246810')).status).toBe(200);
    const field = await agent
      .post('/api/my/fields')
      .send({ villageId, label: 'Canal', enteredArea: '4', enteredUnit: 'acre' });
    expect(field.status).toBe(201);
    return { agent, farmerId, fieldId: field.body.id as number };
  }

  beforeAll(async () => {
    if (!/test/i.test(new URL(url!).pathname)) throw new Error('The database name must contain "test"');
    db = new Kysely({
      dialect: new PostgresDialect({ pool: new pg.Pool({ connectionString: url, max: 10 }) }),
    });
    const user = (role: string, n: number) =>
      one(sql`INSERT INTO app_user (full_name, phone, role, password_hash, hourly_wage)
              VALUES (${`Portal ${role}`}, ${phone(n)}, ${role}::user_role, 'x', 150) RETURNING id`);
    staffId = Number((await user('staff', 8)).id);
    operatorId = Number((await user('operator', 9)).id);
    villageId = Number(
      (
        await one(sql`INSERT INTO village (district_id, name, latitude, longitude)
          VALUES ((SELECT id FROM district WHERE name = 'Indore'), 'Portal village', 22.5517, 75.7603)
          ON CONFLICT (district_id, name) DO UPDATE SET name = EXCLUDED.name RETURNING id`)
      ).id,
    );
    const farmers = createFarmersService(createFarmersStore(db), async () => {});
    const store = createFarmerPortalStore(db);
    app = createApp({
      secret,
      secureCookie: false,
      findUser: createUserFinder(db),
      loadUser: createUserLoader(db),
      limiter: createRateLimiter(50, 60_000),
      accountLimiter: createRateLimiter(50, 60_000),
      hub: createEventHub(),
      farmers,
      farmerPortal: {
        service: createFarmerPortalService({
          store,
          farmers,
          createBooking: (input, actor, limits) => createBooking(db, input, actor, limits),
          hashSecret,
          notify: async () => {},
          now: () => new Date('2027-01-10T10:00:00+05:30'),
        }),
        signupLimiter: createRateLimiter(50, 60_000),
      },
      jobCards: createJobCardsService(
        createJobCardsStore(db),
        storage,
        async () => {},
        () => new Date(),
        undefined,
        store.findFarmerId,
      ),
    });
  });

  afterAll(async () => {
    await db?.destroy();
  });

  it('takes a farmer from sign-up to confirming their own finished work, and keeps everyone else out', async () => {
    const asha = await signUp(1);
    const other = await signUp(2);

    const booked = await asha.agent
      .post('/api/my/bookings')
      .send({ fieldId: asha.fieldId, serviceId: 1, preferredDate: day, estimatedQuantity: 3 });
    expect(booked.status).toBe(201);
    expect(booked.body).toMatchObject({ stage: 'queued', fieldLabel: 'Canal', jobCardId: null });
    expect(booked.body.queuePosition).toBeGreaterThan(0);
    const id = booked.body.id as number;

    // The operator finished the work and added a photo; that flow has its own tests.
    const machine = await one(
      sql`INSERT INTO machine (code, machine_type_id, engine_hours, last_service_engine_hours)
          SELECT ${`PRT-${run}`}, id, 100, 100 FROM machine_type WHERE code = 'tractor' RETURNING id`,
    );
    const card = await one(sql`
      INSERT INTO job_card (booking_id, machine_id, operator_id, started_at, ended_at, hour_meter_start,
                            hour_meter_end, area_covered_acres, finished_field_photo_path)
      VALUES (${id}, ${Number(machine.id)}, ${operatorId}, now() - interval '3 hours', now() - interval '1 minute',
              100, 102, 4, 'job-cards/x.png') RETURNING id`);
    const cardUrl = `/api/job-cards/${Number(card.id)}`;

    const list = await asha.agent.get('/api/my/bookings');
    expect(list.body).toMatchObject({ total: 1, items: [{ id, stage: 'to_confirm' }] });

    // Another farmer sees none of it, by any door.
    expect((await other.agent.get('/api/my/bookings')).body.total).toBe(0);
    for (const path of [`/api/my/bookings/${id}`, cardUrl, `${cardUrl}/photos`])
      expect((await other.agent.get(path)).status).toBe(404);
    expect((await other.agent.post(`${cardUrl}/confirm`).send({})).status).toBe(404);
    expect((await other.agent.post(`${cardUrl}/dispute`).send({ note: 'Not mine' })).status).toBe(404);
    const stolen = { fieldId: asha.fieldId, serviceId: 1, preferredDate: day, estimatedQuantity: 1 };
    expect((await other.agent.post('/api/my/bookings').send(stolen)).body.code).toBe('WRONG_FIELD');

    // The office screens stay closed to a farmer.
    expect((await asha.agent.get('/api/farmers')).status).toBe(403);
    expect((await asha.agent.get('/api/jobs')).status).toBe(403);

    expect((await asha.agent.post(`${cardUrl}/confirm`).send({})).status).toBe(200);
    expect((await asha.agent.get(`/api/my/bookings/${id}`)).body.stage).toBe('confirmed');
    const audit = await one(
      sql`SELECT details FROM audit_log WHERE action = 'job_confirmed' AND entity_id = ${Number(card.id)}`,
    );
    expect(audit.details).toMatchObject({ role: 'farmer' });
  });

  it('gives a known farmer a login only through the office, and a new PIN replaces the old one', async () => {
    const known = { fullName: 'Known Farmer', phone: phone(3), villageId };
    const farmer = await one(sql`INSERT INTO farmer (full_name, phone, village_id)
      VALUES (${known.fullName}, ${known.phone}, ${villageId}) RETURNING id`);
    const claim = await request(app).post('/api/auth/farmer-signup').send(known);
    expect(claim.body.code).toBe('KNOWN_FARMER');

    const store = createFarmerPortalStore(db);
    const farmerId = Number(farmer.id);
    // Two office users at once still make one login.
    const [first, second] = [await hashSecret('111111'), await hashSecret('222222')];
    await Promise.all([
      store.grantAccess(farmerId, first, staffId),
      store.grantAccess(farmerId, second, staffId),
    ]);
    await store.grantAccess(farmerId, await hashSecret('333333'), staffId);
    const logins = await one(
      sql`SELECT count(*)::int AS n FROM farmer_account WHERE farmer_id = ${farmerId} AND granted_by = ${staffId}`,
    );
    expect(logins.n).toBe(1);

    const agent = request.agent(app);
    expect((await signIn(agent, 3, '111111')).status).toBe(401);
    expect((await signIn(agent, 3, '333333')).body.role).toBe('farmer');
    expect((await agent.get('/api/my')).body.id).toBe(farmerId);
  });

  it('keeps a sign-up out until the office has checked the number', async () => {
    const farmerId = await ask(4);
    const waiting = async () =>
      (
        await request(app)
          .get(`/api/farmers?login=waiting&q=${phone(4)}`)
          .set('Cookie', asStaff())
      ).body;
    expect(await waiting()).toMatchObject({ total: 1, items: [{ id: farmerId }] });

    // No password works, and even a token signed for this user opens nothing.
    expect((await signIn(request.agent(app), 4, '246810')).status).toBe(401);
    const login = await one(sql`SELECT user_id FROM farmer_account WHERE farmer_id = ${farmerId}`);
    const cookie = `${AUTH_COOKIE}=${signSession(Number(login.user_id), secret)}`;
    expect((await request(app).get('/api/my').set('Cookie', cookie)).status).toBe(401);
    const booking = { fieldId: 1, serviceId: 1, preferredDate: day, estimatedQuantity: 1 };
    expect((await request(app).post('/api/my/bookings').set('Cookie', cookie).send(booking)).status).toBe(
      401,
    );

    await givePin(farmerId, '135790');
    expect((await waiting()).total).toBe(0);
    const agent = request.agent(app);
    expect((await signIn(agent, 4, '135790')).status).toBe(200);
    expect((await agent.get('/api/my')).body.id).toBe(farmerId);
  });

  it('ends every open session when the office changes the PIN', async () => {
    const { agent, farmerId } = await signUp(5);
    expect((await agent.get('/api/my')).status).toBe(200);
    await givePin(farmerId, '975310');
    expect((await agent.get('/api/my')).status).toBe(401);
    expect((await signIn(agent, 5, '975310')).status).toBe(200);
    expect((await agent.get('/api/my')).status).toBe(200);
  });

  it('lets one of two bookings sent at once take the last waiting place', async () => {
    const { agent, farmerId, fieldId } = await signUp(6);
    const wanted = { fieldId, serviceId: 1, preferredDate: day, estimatedQuantity: 1 };
    const book = () => agent.post('/api/my/bookings').send(wanted);
    for (let n = 0; n < 4; n += 1) expect((await book()).status).toBe(201);

    const results = await Promise.all([book(), book()]);
    expect(results.map((res) => res.status).sort()).toEqual([201, 409]);
    expect(results.find((res) => res.status === 409)?.body.code).toBe('TOO_MANY_WAITING');
    const queued = await one(
      sql`SELECT count(*)::int AS n FROM booking WHERE farmer_id = ${farmerId} AND status = 'queued'`,
    );
    expect(queued.n).toBe(5);

    // The limit is for farmers booking on their own: the office can still add one.
    const office = await createBooking(db, { ...wanted, farmerId }, { id: staffId });
    expect(office.status).toBe('queued');
  });

  it('saves neither the farmer nor the login when the phone already signs in as someone else', async () => {
    const res = await request(app)
      .post('/api/auth/farmer-signup')
      .send({ fullName: 'Same phone', phone: phone(8), villageId });
    expect(res.status).toBe(409);
    expect(res.body.fields.phone).toBeDefined();
    const row = await one(sql`SELECT count(*)::int AS n FROM farmer WHERE phone = ${phone(8)}`);
    expect(row.n).toBe(0);
  });
});
