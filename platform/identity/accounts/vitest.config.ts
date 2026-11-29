import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { conditions: ['@estin/source'] },
  ssr: { resolve: { conditions: ['@estin/source'] } },
  test: {
    include: ['src/**/*.spec.ts'],
    setupFiles: ['reflect-metadata'],
    // Démarrage de NestJS + génération de clés RSA : lent quand toute la CI tourne en parallèle.
    hookTimeout: 60_000,
    testTimeout: 30_000,
  },
});
