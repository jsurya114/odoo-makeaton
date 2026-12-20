// Proves only the web origin gets CORS headers, with credentials, and that preflight is answered.

import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { allowWebOrigin } from './cors.ts';

const webOrigin = 'http://localhost:5173';

function appWithCors() {
  const app = express();
  app.use(allowWebOrigin(webOrigin));
  app.get('/ping', (_req, res) => {
    res.json({ ok: true });
  });
  return app;
}

describe('allowWebOrigin', () => {
  it('lets the web origin read responses, cookie included', async () => {
    const res = await request(appWithCors()).get('/ping').set('Origin', webOrigin);
    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe(webOrigin);
    expect(res.headers['access-control-allow-credentials']).toBe('true');
    expect(res.headers.vary).toMatch(/Origin/);
  });

  it('answers a preflight from the web origin with the allowed methods and headers', async () => {
    const res = await request(appWithCors())
      .options('/ping')
      .set('Origin', webOrigin)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'Content-Type');
    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe(webOrigin);
    expect(res.headers['access-control-allow-methods']).toBe('GET, POST, PATCH, DELETE');
    expect(res.headers['access-control-allow-headers']).toBe('Content-Type, X-Account-Id');
    expect(res.headers['access-control-max-age']).toBe('600');
  });

  it('gives another origin no CORS headers', async () => {
    const res = await request(appWithCors()).get('/ping').set('Origin', 'https://evil.example');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
    expect(res.headers['access-control-allow-credentials']).toBeUndefined();
    expect(res.headers.vary).toMatch(/Origin/);
  });

  it('does not answer a preflight from another origin', async () => {
    const res = await request(appWithCors())
      .options('/ping')
      .set('Origin', 'https://evil.example')
      .set('Access-Control-Request-Method', 'POST');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
    expect(res.headers['access-control-allow-methods']).toBeUndefined();
  });

  it('leaves same-origin requests alone', async () => {
    const res = await request(appWithCors()).get('/ping');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});
