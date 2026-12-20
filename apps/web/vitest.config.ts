// The web app's tests are plain logic (no browser): the offline sync is given fakes, so Node is enough.
import { defineConfig } from 'vitest/config';

export default defineConfig({ test: { environment: 'node', include: ['src/**/*.test.ts'] } });
