import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Some tests play whole rounds: a busy machine may take its time over them.
  test: { include: ['test/**/*.test.ts'], testTimeout: 30000 },
});
