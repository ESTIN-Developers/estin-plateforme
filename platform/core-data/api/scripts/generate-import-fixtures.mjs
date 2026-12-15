#!/usr/bin/env node
// Génère le fixture de 1 000 lignes utilisé par les preuves de performance du lot 2.
// Usage : node platform/core-data/api/scripts/generate-import-fixtures.mjs

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUTPUT_DIR = join(HERE, '..', 'test', 'fixtures', 'import');
const OUTPUT = join(OUTPUT_DIR, 'students-1000.csv');

const HEADER = [
  'registrationNumber',
  'lastName',
  'firstName',
  'sex',
  'birthDate',
  'birthPlace',
  'institutionalEmail',
  'entryYear',
  'academicYearId',
  'cohortId',
  'groupId',
  'status',
].join(';');

function row(index) {
  const number = 7000 + index;
  const sex = index % 2 === 0 ? 'F' : 'M';
  const cohort = index % 3 === 0 ? 'pro-2026-1cs-ia' : 'pro-2026-2cs-ia';
  const group = cohort === 'pro-2026-1cs-ia' ? 'grp-2026-1cs-ia-g1' : 'grp-2026-2cs-ia-g1';
  const day = String(((index - 1) % 28) + 1).padStart(2, '0');
  const month = String(((index - 1) % 12) + 1).padStart(2, '0');
  const lastName = index % 10 === 0 ? 'Étudiant' : 'Import';
  const firstName = `Ligne${String(index).padStart(4, '0')}`;
  return [
    `2026-${number}`,
    lastName,
    firstName,
    sex,
    `2004-${month}-${day}`,
    'Alger',
    `ligne${String(index).padStart(4, '0')}@import.estin.test`,
    '2026',
    'au-2026-2027',
    cohort,
    group,
    'enrolled',
  ].join(';');
}

const lines = [HEADER];
for (let index = 1; index <= 1000; index += 1) {
  lines.push(row(index));
}
mkdirSync(OUTPUT_DIR, { recursive: true });
writeFileSync(OUTPUT, `${lines.join('\n')}\n`, 'utf8');
console.log(`Fixture écrite : ${OUTPUT} (${lines.length - 1} lignes)`);
