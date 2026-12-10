import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.spec.ts'],
    // Keep parameterised titles distinct; Vitest truncates interpolated values at 40 characters.
    taskTitleValueFormatTruncate: 200,
    // The transform cache is not invalidated by tsconfig changes.
    fsModuleCache: false,
  },
});
