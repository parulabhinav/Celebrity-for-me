import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    fileParallelism: false,
    pool: 'forks',
    poolOptions: {
      forks: {
        singleFork: true,
      },
    },
    clearMocks: true,
    restoreMocks: true,
    env: {
      BOOKING_FLOW_MODE: 'PAY_FIRST',
      STORAGE_PROVIDER: 'local',
      ENCRYPTION_KEY_32_BYTES:
        process.env.ENCRYPTION_KEY_32_BYTES ??
        '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    },
  },
});
