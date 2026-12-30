import { defineConfig } from 'vitest/config';

// Tests sans base de données (cible `test`, exécutée par la CI) ; les `*.db.spec.ts` ont besoin de
// PostgreSQL et passent par `test:db` (vitest.db.config.ts).
export default defineConfig({
  resolve: { conditions: ['@estin/source'] },
  ssr: { resolve: { conditions: ['@estin/source'] } },
  test: {
    include: ['src/**/*.spec.ts'],
    exclude: ['**/node_modules/**', '**/dist/**', '**/*.db.spec.ts'],
    setupFiles: ['reflect-metadata'],
  },
});
