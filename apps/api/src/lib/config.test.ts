// Proves the start-up settings refuse a missing, short or example secret.

import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.ts';

const good = 'a'.repeat(32);

describe('loadConfig', () => {
  it('accepts a real secret and applies defaults', () => {
    const config = loadConfig({ JWT_SECRET: good });
    expect(config.PORT).toBe(4000);
    expect(config.WEB_ORIGIN).toBe('http://localhost:5173');
  });

  it('accepts a web origin and refuses one with a path or trailing slash', () => {
    expect(loadConfig({ JWT_SECRET: good, WEB_ORIGIN: 'https://rentals.example' }).WEB_ORIGIN).toBe(
      'https://rentals.example',
    );
    expect(() => loadConfig({ JWT_SECRET: good, WEB_ORIGIN: 'https://rentals.example/' })).toThrow(/origin/);
    expect(() => loadConfig({ JWT_SECRET: good, WEB_ORIGIN: 'https://rentals.example/app' })).toThrow(
      /origin/,
    );
    expect(() => loadConfig({ JWT_SECRET: good, WEB_ORIGIN: 'not a url' })).toThrow();
  });

  it('turns the map search on by default and lets an empty URL switch it off', () => {
    expect(loadConfig({ JWT_SECRET: good }).PLACE_SEARCH_URL).toBe('https://photon.komoot.io/api/');
    expect(loadConfig({ JWT_SECRET: good, PLACE_SEARCH_URL: '' }).PLACE_SEARCH_URL).toBe('');
    expect(() => loadConfig({ JWT_SECRET: good, PLACE_SEARCH_URL: 'not a url' })).toThrow();
  });

  it('refuses a missing secret', () => {
    expect(() => loadConfig({})).toThrow();
  });

  it('refuses a short secret', () => {
    expect(() => loadConfig({ JWT_SECRET: 'short' })).toThrow(/at least 32/);
  });

  it('refuses the example value from .env.example', () => {
    expect(() => loadConfig({ JWT_SECRET: 'change-me-to-a-long-random-string' })).toThrow(/example value/);
  });
});
