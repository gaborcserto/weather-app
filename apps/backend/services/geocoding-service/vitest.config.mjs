import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.spec.ts'],
    // Keep parameterised titles distinct; Vitest truncates interpolated values at 40 characters.
    taskTitleValueFormatTruncate: 200,
    // Load decorator metadata support first, as `src/main.ts` does in production.
    setupFiles: ['reflect-metadata'],
    // The transform cache is not invalidated by tsconfig changes such as `emitDecoratorMetadata`.
    fsModuleCache: false,
  },
});
