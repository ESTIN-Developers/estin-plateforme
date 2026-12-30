#!/usr/bin/env node
// Matrice routes × rôles du README, générée depuis contracts/openapi.yaml (`x-lab-roles`).
//
//   node modules/materiel/tools/routes-matrix.mjs --write   recopie la matrice dans le README
//   node modules/materiel/tools/routes-matrix.mjs --check   code 1 si le README n'est plus à jour
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { parse } = createRequire(new URL('../backend/package.json', import.meta.url))('yaml');
const readme = new URL('../README.md', import.meta.url);
const contract = new URL('../contracts/openapi.yaml', import.meta.url);

const PREFIX = '/api/v1/materiel';
const ROLES = {
  admin: 'Administrateur',
  team_lead: 'Responsable',
  permanent: 'Permanent',
  associate: 'Associé',
  guest: 'Invité',
};
const METHODS = ['get', 'post', 'put', 'patch', 'delete'];
const BEGIN = '<!-- matrice-routes:debut (générée, ne pas modifier à la main) -->';
const END = '<!-- matrice-routes:fin -->';

const rows = [];
for (const [path, item] of Object.entries(parse(readFileSync(contract, 'utf8')).paths)) {
  for (const method of METHODS.filter((name) => item[name])) {
    const operation = item[method];
    const cells = Object.keys(ROLES).map((role) => {
      if (operation['x-roles'] === 'public') return 'public';
      return operation['x-lab-roles'].includes(role) ? 'oui' : '—';
    });
    const route = `\`${method.toUpperCase()} ${path.slice(PREFIX.length) || '/'}\``;
    rows.push(`| ${[route, operation.summary, ...cells].join(' | ')} |`);
  }
}
const matrix = [
  BEGIN,
  '',
  `${rows.length} opérations, sous \`${PREFIX}\`.`,
  '',
  `| Route | Description | ${Object.values(ROLES).join(' | ')} |`,
  `|${'---|'.repeat(2 + Object.keys(ROLES).length)}`,
  ...rows,
  '',
  END,
].join('\n');

const text = readFileSync(readme, 'utf8').replaceAll('\r\n', '\n');
const start = text.indexOf(BEGIN);
const end = text.indexOf(END);
if (start === -1 || end < start) {
  console.error('README : marqueurs de la matrice absents.');
  process.exit(1);
}
const updated = text.slice(0, start) + matrix + text.slice(end + END.length);
if (process.argv.includes('--write')) writeFileSync(readme, updated);
else if (updated !== text) {
  console.error(
    'README : la matrice ne correspond plus au contrat. Lancer : node modules/materiel/tools/routes-matrix.mjs --write',
  );
  process.exit(1);
}
console.log('README : matrice routes × rôles à jour.');
