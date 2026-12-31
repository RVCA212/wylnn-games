import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Some tests ride a whole run from the top to the bottom: a slow computer gets the time for it.
  test: { include: ['test/**/*.test.ts'], testTimeout: 30_000 },
});
