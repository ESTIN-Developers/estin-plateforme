import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { conditions: ['@estin/source'] },
  ssr: { resolve: { conditions: ['@estin/source'] } },
  test: {
    include: ['src/**/*.spec.{ts,tsx}'],
    // Pages rendues dans un DOM (Testing Library) : effets, clics, formulaires.
    environment: 'jsdom',
    setupFiles: ['src/test-setup.ts'],
  },
});
