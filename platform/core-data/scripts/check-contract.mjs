#!/usr/bin/env node
// Vérifie que le serveur de maquettes alimenté par les données respecte le contrat :
// toutes les requêtes passent par un proxy Prism (--errors) qui valide requêtes et réponses.
// Prérequis (voir mock/README.md) :
//   node platform/core-data/mock/server.mjs                                  (port 4011)
//   npx @stoplight/prism-cli@5 proxy platform/core-data/contracts/referentiel.openapi.yaml http://localhost:4011 --port 4012 --errors
// Usage : node platform/core-data/scripts/check-contract.mjs [http://localhost:4012]

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = `${process.argv[2] ?? 'http://localhost:4012'}/api/v1/core-data`;
const DATA = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const load = (name) => JSON.parse(readFileSync(join(DATA, `${name}.json`), 'utf8'));
const AUTH = { Authorization: 'Bearer maquette' };

const cases = [
  ['/students', 200],
  ['/students?level=3CS&departmentId=dep-0002', 200],
  ['/students?groupId=grp-2026-1cp-g1&pageSize=100', 200],
  ['/students?status=graduated&academicYearId=au-2025-2026', 200],
  ['/students?ids=etu-0001,etu-0083', 200],
  ['/students?q=taleb&sort=-registrationNumber', 200],
  // Requête invalide : le proxy Prism la rejette lui-même (422) avant de la transmettre.
  ['/students?pageSize=500', 422],
  ['/students/etu-9999', 404],
  ['/students', 401, {}],
  ['/teachers', 200],
  ['/teachers?departmentId=dep-0003&employmentStatus=permanent', 200],
  ['/teachers?grade=PR', 200],
  ['/teachers?q=cryptographie', 200],
  ['/cohorts', 200],
  ['/cohorts?academicYearId=au-2025-2026', 200],
  ['/cohorts?cycle=preparatory', 200],
  ['/rooms', 200],
  ['/rooms?type=computer_lab&minCapacity=20', 200],
  ['/rooms?equipment=projector,video_conference', 200],
  ['/rooms?active=false', 200],
  ['/departments', 200],
  ['/academic-years', 200],
  ['/academic-years?status=current', 200],
];
// Chaque fiche du jeu de données, une par une : valide toutes les données contre les schémas.
for (const [file, path] of [
  ['students', 'students'],
  ['teachers', 'teachers'],
  ['cohorts', 'cohorts'],
  ['rooms', 'rooms'],
  ['departments', 'departments'],
  ['academic-years', 'academic-years'],
]) {
  for (const x of load(file)) cases.push([`/${path}/${x.id}`, 200]);
}

let failures = 0;
for (const [path, expected, headers = AUTH] of cases) {
  const res = await fetch(BASE + path, { headers });
  const body = await res.text();
  const violations = res.headers.get('sl-violations');
  if (res.status !== expected || violations) {
    failures += 1;
    console.error(
      `ÉCHEC ${path} : ${res.status} (attendu ${expected})${violations ? `\n  violations : ${violations}` : ''}\n  ${body.slice(0, 300)}`,
    );
  }
}
console.log(`${cases.length - failures}/${cases.length} requêtes conformes au contrat.`);
process.exit(failures ? 1 : 0);
