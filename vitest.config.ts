import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    exclude: ['tests/e2e/**', 'node_modules/**'],
    // Colours on, as on CI runners, so code that leaks escape codes into plain output fails locally too.
    env: { FORCE_COLOR: '1' },
  },
});
