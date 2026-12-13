import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { conditions: ['@estin/source'] },
  ssr: { resolve: { conditions: ['@estin/source'] } },
  test: {
    include: ['src/**/*.spec.{ts,tsx}'],
    // Génération de clés RSA et serveur OIDC local dans les tests.
    testTimeout: 30_000,
  },
});
