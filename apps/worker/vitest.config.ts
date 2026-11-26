import { defineConfig } from 'vitest/config';
import { TEST_DATABASE_URL } from './test/global-setup';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    globalSetup: ['test/global-setup.ts'],
    testTimeout: 30_000,
    hookTimeout: 60_000,
    fileParallelism: false,
    env: { LOG_LEVEL: 'silent', DATABASE_URL: TEST_DATABASE_URL },
  },
});
