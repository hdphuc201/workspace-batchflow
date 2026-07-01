import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    maxWorkers: 1,
    pool: 'threads',
    testTimeout: 15000,
    setupFiles: ['./tests/setup.ts'],
  },
});
