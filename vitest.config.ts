import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: [
      'tests/unit/**/*.test.{ts,tsx}',
      'tests/integration/**/*.test.{ts,tsx}',
      'tests/adversarial/**/*.test.{ts,tsx}',
      'tests/benchmarks/**/*.test.{ts,tsx}',
    ],
    setupFiles: ['tests/setup.ts'],
    environment: 'node',
    reporters: ['default'],
    testTimeout: 30_000,
    hookTimeout: 30_000,
    pool: 'forks',
  },
});
