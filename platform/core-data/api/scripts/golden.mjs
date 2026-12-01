#!/usr/bin/env node
// Génère les réponses de référence de la maquette 4011 dans `test/golden/`.
//
// Ces fichiers servent au test de non-régression « maquette ↔ service » (P2-S2-09) : le service
// réel doit renvoyer exactement le même JSON que la maquette sur ces appels. Régénérer après une
// évolution volontaire des données ou de la maquette :
//
//   node platform/core-data/api/scripts/golden.mjs
//
// La maquette n'est pas un service externe : elle est lancée localement, sur un port libre.

import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const API = join(HERE, '..');
const MOCK = join(API, '..', 'mock', 'server.mjs');
const OUT = join(API, 'test', 'golden');
const PREFIX = '/api/v1/core-data';

/** Jeton lisible par la maquette (elle ne vérifie pas la signature) : administration. */
const token = (() => {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const header = encode({ alg: 'RS256', typ: 'JWT' });
  const payload = encode({
    person_id: 'adm-0001',
    roles: ['administration'],
    exp: Math.floor(Date.now() / 1000) + 3600,
  });
  return `${header}.${payload}.signature`;
})();

const calls = [
  ['departments', '/departments'],
  ['department-dep-0002', '/departments/dep-0002'],
  ['academic-years', '/academic-years'],
  ['academic-year-au-2026-2027', '/academic-years/au-2026-2027'],
  [
    'cohorts-3cs-ia',
    '/cohorts?academicYearId=au-2026-2027&level=3CS&departmentId=dep-0002',
  ],
  ['cohort-pro-2026-3cs-ia', '/cohorts/pro-2026-3cs-ia'],
  ['rooms', '/rooms?pageSize=100'],
  ['room-sal-c101', '/rooms/sal-c101'],
  ['teachers', '/teachers?pageSize=100'],
  ['teacher-ens-0009', '/teachers/ens-0009'],
  ['students-3cs-ia', '/students?level=3CS&departmentId=dep-0002'],
  ['student-etu-0083', '/students/etu-0083'],
  ['students-graduated-2025', '/students?status=graduated&academicYearId=au-2025-2026'],
];

const child = spawn(process.execPath, [MOCK, '--port', '0'], {
  env: { ...process.env, CORE_DATA_MOCK_QUIET: '1' },
  stdio: ['ignore', 'pipe', 'pipe'],
});

const baseUrl = await new Promise((resolve, reject) => {
  let buffer = '';
  const timer = setTimeout(() => reject(new Error('La maquette ne démarre pas (5 s).')), 5000);
  child.stdout.on('data', (chunk) => {
    buffer += chunk.toString();
    const match = /http:\/\/localhost:(\d+)/.exec(buffer);
    if (match) {
      clearTimeout(timer);
      resolve(`http://localhost:${match[1]}${PREFIX}`);
    }
  });
  child.on('error', reject);
});

try {
  mkdirSync(OUT, { recursive: true });
  const index = [];
  for (const [name, path] of calls) {
    const response = await fetch(`${baseUrl}${path}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) {
      throw new Error(`${path} → HTTP ${response.status}`);
    }
    const body = await response.json();
    writeFileSync(join(OUT, `${name}.json`), `${JSON.stringify(body, null, 2)}\n`, 'utf8');
    index.push({ name, path });
    console.log(`✓ ${name}`);
  }
  writeFileSync(join(OUT, 'index.json'), `${JSON.stringify(index, null, 2)}\n`, 'utf8');
  console.log(`${index.length} réponses de référence écrites dans ${OUT}`);
} finally {
  child.kill();
}
