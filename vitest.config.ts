import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: [
      'packages/**/src/**/*.test.ts',
      'tools/**/src/**/*.test.ts',
      'workers/**/src/**/*.test.ts',
      'apps/**/src/**/*.test.ts',
      'tests/**/*.test.ts',
    ],
    environment: 'node',
    reporters: ['default'],
  },
});
