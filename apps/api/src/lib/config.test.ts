// Proves the start-up settings refuse a missing, short or example secret.

import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.ts';

const good = 'a'.repeat(32);

describe('loadConfig', () => {
  it('accepts a real secret and applies defaults', () => {
    const config = loadConfig({ JWT_SECRET: good });
    expect(config.PORT).toBe(4000);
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
