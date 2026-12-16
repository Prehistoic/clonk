import { defineConfig } from 'vitest/config';

// End-to-end tests drive the built CLI (dist/) in a real pseudo-terminal: run `npm run test:e2e`.
export default defineConfig({
  test: {
    include: ['tests/e2e/**/*.e2e.test.ts'],
    testTimeout: 30_000,
  },
});
