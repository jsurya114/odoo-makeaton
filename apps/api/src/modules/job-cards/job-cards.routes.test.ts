// Proves the job card routes: who may call each one, what bad input gets, and that the photo upload refuses what
// it should before the service sees it. The service is a fake.

import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app.ts';
import { createRateLimiter } from '../../lib/rate-limit.ts';
import { createEventHub } from '../../lib/sse.ts';
import { AUTH_COOKIE, signSession } from '../../middleware/auth.ts';
import type { JobCardsService } from './job-cards.service.ts';

const secret = 'test-secret-with-enough-length-32chars';
const roles: Record<number, string> = { 1: 'owner', 2: 'staff', 3: 'operator' };
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);

function build() {
  const page = { items: [], total: 0, page: 1, pageSize: 20, pages: 0 };
  const service: JobCardsService = {
    listJobs: vi.fn(async () => page),
    start: vi.fn(async () => ({ id: 1 }) as never),
    get: vi.fn(async () => ({ id: 1 }) as never),
    finish: vi.fn(async () => ({ id: 1 }) as never),
    savePhoto: vi.fn(async () => ({ id: 1 }) as never),
    listPhotos: vi.fn(async () => page),
    removePhoto: vi.fn(async () => undefined),
    photoFile: vi.fn(async () => ({ path: '/nowhere', contentType: 'image/png' })),
    confirm: vi.fn(async () => ({ id: 1 }) as never),
    dispute: vi.fn(async () => ({ id: 1 }) as never),
  };
  const app = createApp({
    secret,
    secureCookie: false,
    findUser: async () => undefined,
    loadUser: async (id) => (roles[id] ? { id, role: roles[id]!, isActive: true } : undefined),
    limiter: createRateLimiter(5, 60_000),
    accountLimiter: createRateLimiter(20, 60_000),
    hub: createEventHub(),
    jobCards: service,
  });
  return { app, service };
}
const as = (userId: number) => `${AUTH_COOKIE}=${signSession(userId, secret)}`;

describe('who may call what', () => {
  it.each([
    [undefined, 401],
    [3, 200],
    [2, 200],
    [1, 200],
  ])('GET /jobs as user %s gives %i', async (userId, status) => {
    const req = request(build().app).get('/api/jobs');
    expect((await (userId ? req.set('Cookie', as(userId)) : req)).status).toBe(status);
  });

  it.each([
    ['/api/job-cards', { bookingId: 1, hourMeterStart: '1200.0' }],
    ['/api/job-cards/1/finish', { hourMeterEnd: '1204.5', areaCoveredAcres: '3' }],
  ])('only an operator may POST %s', async (path, body) => {
    const { app } = build();
    expect((await request(app).post(path).set('Cookie', as(2)).send(body)).status).toBe(403);
    expect((await request(app).post(path).set('Cookie', as(1)).send(body)).status).toBe(403);
    expect((await request(app).post(path).set('Cookie', as(3)).send(body)).status).toBeLessThan(300);
  });

  it.each(['/api/job-cards/1/confirm', '/api/job-cards/1/dispute'])(
    'the operator, staff and owner may POST %s, an anonymous caller may not',
    async (path) => {
      const { app } = build();
      const body = { note: 'The corner is not done' };
      expect((await request(app).post(path).send(body)).status).toBe(401);
      for (const userId of [1, 2, 3])
        expect((await request(app).post(path).set('Cookie', as(userId)).send(body)).status).toBe(200);
    },
  );

  it('passes the signed-in operator to the service, never one from the body', async () => {
    const { app, service } = build();
    await request(app)
      .post('/api/job-cards')
      .set('Cookie', as(3))
      .send({ bookingId: 1, hourMeterStart: '1200.0', operatorId: 99 });
    expect(service.start).toHaveBeenCalledWith(
      { id: 3, role: 'operator' },
      { bookingId: 1, hourMeterStart: '1200.0' },
    );
  });

  it('never lets a browser or proxy keep job data', async () => {
    expect((await request(build().app).get('/api/jobs').set('Cookie', as(3))).headers['cache-control']).toBe(
      'no-store',
    );
  });
});

describe('validation', () => {
  it('names the stuck-time reason when it is missing', async () => {
    const res = await request(build().app)
      .post('/api/job-cards/1/finish')
      .set('Cookie', as(3))
      .send({ hourMeterEnd: '1204.5', downtimeMinutes: 60, areaCoveredAcres: '3' });
    expect(res.status).toBe(400);
    expect(res.body.fields.downtimeReason).toBe('Say why the machine was stuck');
  });

  it('refuses a job-card id that is not a number', async () => {
    expect((await request(build().app).get('/api/job-cards/abc').set('Cookie', as(3))).status).toBe(400);
  });
});

describe('photo list and file', () => {
  it('lets only an operator remove a photo, and answers 204', async () => {
    const { app, service } = build();
    expect((await request(app).delete('/api/job-cards/1/photos/5')).status).toBe(401);
    for (const userId of [1, 2])
      expect((await request(app).delete('/api/job-cards/1/photos/5').set('Cookie', as(userId))).status).toBe(
        403,
      );
    const res = await request(app).delete('/api/job-cards/1/photos/5').set('Cookie', as(3));
    expect(res.status).toBe(204);
    expect(service.removePhoto).toHaveBeenCalledWith(expect.objectContaining({ id: 3 }), 1, 5);
  });

  it('refuses a photo id that is not a number', async () => {
    const res = await request(build().app).delete('/api/job-cards/1/photos/abc').set('Cookie', as(3));
    expect(res.status).toBe(400);
  });

  it("lists a card's photos for the operator, staff and owner", async () => {
    const { app, service } = build();
    for (const userId of [1, 2, 3])
      expect((await request(app).get('/api/job-cards/1/photos').set('Cookie', as(userId))).status).toBe(200);
    expect(vi.mocked(service.listPhotos).mock.calls[0]?.[2]).toEqual({ page: 1, pageSize: 20 });
  });

  it('refuses a photo id that is not a number', async () => {
    const res = await request(build().app).get('/api/job-cards/1/photos/abc/file').set('Cookie', as(2));
    expect(res.status).toBe(400);
  });

  it('asks the service for the photo of that card', async () => {
    const { app, service } = build();
    // Any file that exists will do: the route only has to send what the service points to.
    vi.mocked(service.photoFile).mockResolvedValueOnce({
      path: new URL(import.meta.url).pathname,
      contentType: 'image/png',
    });
    await request(app).get('/api/job-cards/1/photos/5/file').set('Cookie', as(2));
    expect(service.photoFile).toHaveBeenCalledWith({ id: 2, role: 'staff' }, 1, 5);
  });
});

describe('photo upload', () => {
  it('hands the service the bytes of the "photo" part', async () => {
    const { app, service } = build();
    const res = await request(app)
      .post('/api/job-cards/1/photos')
      .set('Cookie', as(3))
      .attach('photo', png, 'field.png');
    expect(res.status).toBe(201);
    expect(vi.mocked(service.savePhoto).mock.calls[0]?.[2]).toEqual(png);
  });

  it('refuses a request with no file', async () => {
    const { app, service } = build();
    const res = await request(app).post('/api/job-cards/1/photos').set('Cookie', as(3));
    expect(res.status).toBe(400);
    expect(service.savePhoto).not.toHaveBeenCalled();
  });

  it('refuses a file in another part', async () => {
    const res = await request(build().app)
      .post('/api/job-cards/1/photos')
      .set('Cookie', as(3))
      .attach('file', png, 'field.png');
    expect(res.status).toBe(400);
  });

  it('refuses a file over 5 MB with 413', async () => {
    const { app, service } = build();
    const res = await request(app)
      .post('/api/job-cards/1/photos')
      .set('Cookie', as(3))
      .attach('photo', Buffer.alloc(5 * 1024 * 1024 + 1), 'big.png');
    expect(res.status).toBe(413);
    expect(service.savePhoto).not.toHaveBeenCalled();
  });

  it('keeps staff from uploading', async () => {
    expect(
      (
        await request(build().app)
          .post('/api/job-cards/1/photos')
          .set('Cookie', as(2))
          .attach('photo', png, 'field.png')
      ).status,
    ).toBe(403);
  });
});
