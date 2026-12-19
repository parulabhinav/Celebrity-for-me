import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    fileParallelism: false,
    clearMocks: true,
    restoreMocks: true,
    env: {
      ENCRYPTION_KEY_32_BYTES:
        process.env.ENCRYPTION_KEY_32_BYTES ??
        '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    },
  },
});
