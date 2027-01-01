import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Some tests are whole fights, one after the other: a slow computer gets the time for it.
  test: { include: ['test/**/*.test.ts'], testTimeout: 30_000 },
});
