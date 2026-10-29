#!/usr/bin/env node
// Fabrique un JWT NON SIGNÉ (alg "none") pour essayer les règles d'accès du serveur de maquettes.
// Ne fonctionne qu'avec les maquettes : le vrai jeton viendra de P1 (Keycloak).
// Usage : node platform/core-data/mock/token.mjs <rôle> [identifiant]
//   node platform/core-data/mock/token.mjs student etu-0083
//   node platform/core-data/mock/token.mjs teacher ens-0009

const ROLES = ['student', 'teacher', 'administration', 'department_head'];
const [role, personId] = process.argv.slice(2);
if (!ROLES.includes(role)) {
  console.error(`Rôle attendu : ${ROLES.join(', ')}`);
  process.exit(1);
}
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const now = Math.floor(Date.now() / 1000);
const claims = { sub: personId ?? `${role}-maquette`, personId: personId ?? null, roles: [role], iat: now, exp: now + 8 * 3600 };
console.log(`${b64({ alg: 'none', typ: 'JWT' })}.${b64(claims)}.`);
