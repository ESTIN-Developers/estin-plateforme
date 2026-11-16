import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { packageRoot } from './helpers.js';

describe('schéma Prisma préliminaire (core_data)', () => {
  // Le CLI Prisma démarre lentement sur un poste chargé : marge large.
  it('est valide', { timeout: 120_000 }, () => {
    const output = execFileSync(
      process.execPath,
      [join(packageRoot, 'node_modules', 'prisma', 'build', 'index.js'), 'validate'],
      {
        cwd: packageRoot,
        encoding: 'utf8',
        env: { ...process.env, PRISMA_HIDE_UPDATE_MESSAGE: '1' },
      },
    );
    expect(output).toContain('is valid');
  });
});
