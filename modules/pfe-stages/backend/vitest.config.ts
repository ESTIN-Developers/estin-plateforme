import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { conditions: ['@estin/source'] },
  ssr: { resolve: { conditions: ['@estin/source'] } },
  test: {
    include: ['src/**/*.spec.ts'],
    exclude: ['src/**/*.db.spec.ts'],
    setupFiles: ['reflect-metadata'],
  },
});
