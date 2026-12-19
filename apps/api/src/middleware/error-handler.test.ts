// Proves each error source becomes the one response format.

import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { HttpError } from '../lib/http-error.ts';
import { createApp } from '../app.ts';
import { errorHandler, notFoundHandler } from './error-handler.ts';

function appThatThrows(error: unknown) {
  const app = express();
  app.get('/boom', () => {
    throw error;
  });
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

describe('error handler', () => {
  it('returns an HttpError as { error, code }', async () => {
    const res = await request(appThatThrows(new HttpError(403, 'No'))).get('/boom');
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: 'No', code: 'FORBIDDEN' });
  });

  it('turns a Zod error into 400 with per-field messages', async () => {
    const result = z.object({ phone: z.string().length(10, 'Enter 10 digits') }).safeParse({ phone: '1' });
    const res = await request(appThatThrows(result.error)).get('/boom');
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION');
    expect(res.body.fields).toEqual({ phone: 'Enter 10 digits' });
  });

  it.each([
    ['23P01', 'machine_no_double_booking', 409, 'MACHINE_BUSY'],
    ['23505', 'tool_checkout_one_open_per_tool', 409, 'TOOL_OUT'],
    ['23503', 'booking_field_of_farmer_fkey', 400, 'WRONG_FIELD'],
    ['23514', 'override_is_explained', 400, 'QUEUE_REASON'],
  ])('maps database code %s (%s)', async (code, constraint, status, appCode) => {
    const res = await request(appThatThrows({ code, constraint, message: 'raw' })).get('/boom');
    expect(res.status).toBe(status);
    expect(res.body.code).toBe(appCode);
    expect(JSON.stringify(res.body)).not.toContain('raw');
  });

  it('reports a service-hours clash as 409 with the database sentence', async () => {
    const message = 'TR-03 has 1 h left before its service; this job needs 3 h';
    const res = await request(
      appThatThrows({ code: '23514', constraint: 'machine_within_service_hours', message }),
    ).get('/boom');
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: message, code: 'MACHINE_SERVICE_DUE' });
  });

  it('hides unexpected errors behind a generic 500', async () => {
    const res = await request(appThatThrows(new Error('password=secret'))).get('/boom');
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain('secret');
  });

  it('returns 404 for an unknown route', async () => {
    const res = await request(appThatThrows(new Error('x'))).get('/nope');
    expect(res.status).toBe(404);
  });

  it('maps malformed JSON to 400 BAD_JSON, not 500', async () => {
    const res = await request(createApp())
      .post('/api/health')
      .set('Content-Type', 'application/json')
      .send('{bad');
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('BAD_JSON');
  });

  it('maps an oversized body to 413 and applies the 100 KB limit', async () => {
    const body = JSON.stringify({ text: 'x'.repeat(150 * 1024) });
    const res = await request(createApp())
      .post('/api/health')
      .set('Content-Type', 'application/json')
      .send(body);
    expect(res.status).toBe(413);
    expect(res.body.code).toBe('TOO_LARGE');
  });

  it('maps the meter checks from the database', async () => {
    const res = await request(
      appThatThrows({ code: '23514', constraint: 'meter_within_elapsed_time', message: 'raw' }),
    ).get('/boom');
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('METER_IMPLAUSIBLE');
  });
});
