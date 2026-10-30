#!/usr/bin/env node
// Fabrique un JWT NON SIGNÉ (alg "none") au format des claims de P1
// (platform/identity/contracts/jwt-claims.schema.json), pour essayer les règles d'accès de la
// maquette « données ». Ne sert qu'aux maquettes : le vrai jeton vient de Keycloak (P1).
//
// Usage : node platform/core-data/mock/token.mjs <identifiant> [rôle…]
//   node platform/core-data/mock/token.mjs etu-0083                  # student, déduit
//   node platform/core-data/mock/token.mjs ens-0009                  # teacher + department-head (chef du département)
//   node platform/core-data/mock/token.mjs adm-0001                  # administration (pas de fiche au référentiel)
//   node platform/core-data/mock/token.mjs ens-0010 teacher          # rôles imposés
// Les rôles par défaut sont déduits du jeu de données ; `tst-0001` n'a aucun rôle.

import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROLES = ['student', 'teacher', 'administration', 'department-head'];
const DATA = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const load = (name) => JSON.parse(readFileSync(join(DATA, `${name}.json`), 'utf8'));

const [personId, ...forcedRoles] = process.argv.slice(2);
if (!/^(etu|ens|adm|tst)-[0-9]{4}$/.test(personId ?? '')) {
  console.error('Identifiant attendu : etu-NNNN, ens-NNNN, adm-NNNN ou tst-NNNN.');
  process.exit(1);
}
const unknownRole = forcedRoles.find((r) => !ROLES.includes(r));
if (unknownRole) {
  console.error(`Rôle inconnu « ${unknownRole} ». Rôles : ${ROLES.join(', ')}`);
  process.exit(1);
}

let person = { firstName: 'Agent', lastName: 'Maquette' };
let roles = [];
let departmentId;
if (personId.startsWith('etu-')) {
  person = load('students').find((s) => s.id === personId);
  roles = ['student'];
  departmentId = person?.departmentId;
} else if (personId.startsWith('ens-')) {
  person = load('teachers').find((t) => t.id === personId);
  const heads = load('departments').filter((d) => d.headTeacherId === personId);
  roles = heads.length ? ['teacher', 'department-head'] : ['teacher'];
  departmentId = person?.departmentId;
} else if (personId.startsWith('adm-')) {
  roles = ['administration'];
}
if (!person) {
  console.error(`${personId} n'existe pas dans le jeu de données.`);
  process.exit(1);
}
if (forcedRoles.length) roles = forcedRoles;

const now = Math.floor(Date.now() / 1000);
const claims = {
  person_id: personId,
  ...(roles.length ? { roles } : {}),
  ...(departmentId ? { department_id: departmentId } : {}),
  preferred_username: personId,
  name: `${person.firstName} ${person.lastName}`,
  given_name: person.firstName,
  family_name: person.lastName,
  email: person.institutionalEmail ?? `${personId}@estin.test`,
  iss: 'http://localhost:8080/realms/estin',
  aud: ['estin-api'],
  sub: randomUUID(),
  azp: 'estin-dev-cli',
  typ: 'Bearer',
  iat: now,
  exp: now + 8 * 3600,
};
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
console.log(`${b64({ alg: 'none', typ: 'JWT' })}.${b64(claims)}.`);
