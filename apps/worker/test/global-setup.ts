import { execSync } from 'node:child_process';
import { join } from 'node:path';

export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgresql://lomi:lomi@localhost:5433/lomi_test';
export const TEST_REDIS_URL = process.env.TEST_REDIS_URL ?? 'redis://localhost:6380/1';

export default function setup(): void {
  execSync('pnpm exec prisma migrate deploy', {
    cwd: join(__dirname, '../../../packages/db'),
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
    stdio: 'pipe',
  });
}
