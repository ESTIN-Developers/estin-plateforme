#!/usr/bin/env node
// Linter OpenAPI (règles « recommended » de Redocly) sur le contrat source et le contrat publié.
// Configuration : contracts/redocly.yaml. Usage : node scripts/lint-contract.mjs

import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lint, loadConfig, formatProblems } from '@redocly/openapi-core';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const config = await loadConfig({ configPath: join(ROOT, 'contracts', 'redocly.yaml') });

let failed = false;
for (const file of [
  'contracts/source/referentiel.openapi.yaml',
  'contracts/referentiel.openapi.yaml',
]) {
  const problems = await lint({ ref: join(ROOT, file), config });
  const counts = { error: 0, warn: 0 };
  for (const p of problems) counts[p.severity] = (counts[p.severity] ?? 0) + 1;
  if (problems.length)
    formatProblems(problems, {
      format: 'stylish',
      totals: { errors: counts.error, warnings: counts.warn, ignored: 0 },
      version: '',
    });
  console.log(`${file} : ${counts.error} erreur(s), ${counts.warn} avertissement(s)`);
  if (counts.error || counts.warn) failed = true;
}
process.exit(failed ? 1 : 0);
