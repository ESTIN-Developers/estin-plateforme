#!/usr/bin/env node
// Construit les artefacts publiés à partir de contracts/source/referentiel.openapi.yaml :
//   - contracts/referentiel.openapi.yaml : contrat autonome (références externes intégrées,
//     dont le schéma d'erreur de P3), monté tel quel dans le mock Prism du Docker Compose ;
//   - src/generated/referentiel.ts : types TypeScript (openapi-typescript).
// Usage : node scripts/generate-contract.mjs          (régénère)
//         node scripts/generate-contract.mjs --check  (échoue si les fichiers ne sont pas à jour)

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundle, createConfig, stringifyYaml } from '@redocly/openapi-core';
import openapiTS, { astToString } from 'openapi-typescript';
import { formatGenerated } from './format.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = join(ROOT, 'contracts', 'source', 'referentiel.openapi.yaml');
const PUBLISHED = join(ROOT, 'contracts', 'referentiel.openapi.yaml');
const TYPES = join(ROOT, 'src', 'generated', 'referentiel.ts');
const check = process.argv.includes('--check');

const HEADER = [
  '# FICHIER GÉNÉRÉ — ne pas éditer.',
  '# Source : platform/core-data/contracts/source/referentiel.openapi.yaml',
  '# Régénérer : pnpm --filter @estin/core-data-contracts generate',
  '',
].join('\n');

const config = await createConfig({});
const { bundle: result, problems } = await bundle({ ref: SOURCE, config, dereference: false });
const errors = problems.filter((p) => p.severity === 'error');
if (errors.length) {
  console.error(errors.map((p) => p.message).join('\n'));
  process.exit(1);
}
const document = result.parsed;

// Le schéma d'erreur de P3 est intégré sous components/schemas : son `$id` et son `$schema`
// changeraient la base de résolution de ses références internes, on les retire, et le composant
// reprend le nom `Error` du contrat source.
const schemas = document.components.schemas;
const bundledError = Object.keys(schemas).find((name) => name.startsWith('error.schema'));
if (bundledError) {
  const errorSchema = { ...schemas[bundledError] };
  delete errorSchema.$id;
  delete errorSchema.$schema;
  delete schemas[bundledError];
  schemas.Error = errorSchema;
  const rename = (node) => {
    if (Array.isArray(node)) return node.forEach(rename);
    if (!node || typeof node !== 'object') return;
    if (node.$ref === `#/components/schemas/${bundledError}`)
      node.$ref = '#/components/schemas/Error';
    Object.values(node).forEach(rename);
  };
  rename(document);
}

const yaml = HEADER + stringifyYaml(document, { lineWidth: -1, noRefs: true });

const ast = await openapiTS(document, { alphabetize: false });
const types = [
  '// FICHIER GÉNÉRÉ par scripts/generate-contract.mjs (openapi-typescript) — ne pas éditer.',
  '// Source : contracts/source/referentiel.openapi.yaml',
  '',
  astToString(ast),
].join('\n');

const outputs = [
  [PUBLISHED, await formatGenerated(PUBLISHED, yaml)],
  [TYPES, await formatGenerated(TYPES, types)],
];
let stale = false;
for (const [file, content] of outputs) {
  const current = existsSync(file) ? readFileSync(file, 'utf8').replace(/\r\n/g, '\n') : null;
  if (current === content) continue;
  if (check) {
    console.error(
      `Pas à jour : ${file.slice(ROOT.length + 1)} — lancer « pnpm --filter @estin/core-data-contracts generate ».`,
    );
    stale = true;
  } else {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
    console.log(`Écrit : ${file.slice(ROOT.length + 1)}`);
  }
}
process.exit(stale ? 1 : 0);
