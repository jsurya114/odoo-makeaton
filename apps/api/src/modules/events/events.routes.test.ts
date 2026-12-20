// Proves the live stream is closed to partners and farmers, who sign up publicly, and open to the business's own people.

import { get, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../app.ts';
import { createRateLimiter } from '../../lib/rate-limit.ts';
import { createEventHub } from '../../lib/sse.ts';
import { AUTH_COOKIE, signSession } from '../../middleware/auth.ts';

const secret = 'test-secret-with-enough-length-32chars';
const roles: Record<number, string> = { 1: 'owner', 2: 'staff', 3: 'operator', 4: 'partner', 5: 'farmer' };

const app = createApp({
  secret,
  secureCookie: false,
  findUser: async () => undefined,
  loadUser: async (id) => (roles[id] ? { id, role: roles[id]!, isActive: true } : undefined),
  limiter: createRateLimiter(5, 60_000),
  accountLimiter: createRateLimiter(20, 60_000),
  hub: createEventHub(),
});
const as = (userId: number) => `${AUTH_COOKIE}=${signSession(userId, secret)}`;

describe('GET /events', () => {
  it('refuses anyone signed out, a partner and a farmer', async () => {
    expect((await request(app).get('/api/events')).status).toBe(401);
    expect((await request(app).get('/api/events').set('Cookie', as(4))).status).toBe(403);
    expect((await request(app).get('/api/events').set('Cookie', as(5))).status).toBe(403);
  });

  // The stream never ends, so read the status and type from the headers, then hang up.
  let server: Server;
  beforeAll(
    () =>
      new Promise<void>((resolve) => {
        server = app.listen(0, () => resolve());
      }),
  );
  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

  it.each([1, 2, 3])('streams to the owner, staff and operators (user %i)', async (userId) => {
    const { port } = server.address() as AddressInfo;
    const opened = await new Promise<{ status: number | undefined; type: string | undefined }>(
      (resolve, reject) => {
        const req = get({ port, path: '/api/events', headers: { Cookie: as(userId) } }, (res) => {
          resolve({ status: res.statusCode, type: res.headers['content-type'] });
          req.destroy();
        });
        req.on('error', reject);
      },
    );
    expect(opened.status).toBe(200);
    expect(opened.type).toContain('text/event-stream');
  });
});
