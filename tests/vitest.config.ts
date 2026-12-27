import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { include: ['**/*.test.ts', '**/*.test.tsx'], exclude: ['node_modules/**'], testTimeout: 30000, hookTimeout: 60000 },
});
