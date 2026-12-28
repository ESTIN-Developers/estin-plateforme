#!/usr/bin/env node
// Matrice routes × rôles du module PFE, générée depuis `contracts/openapi.yaml` (champ `x-roles`).
//
// Depuis la racine du dépôt :
//   node modules/pfe/tools/routes-matrix.mjs           affiche la matrice
//   node modules/pfe/tools/routes-matrix.mjs --write   la recopie dans README.md, entre les marqueurs
//   node modules/pfe/tools/routes-matrix.mjs --check   code 1 si la section du README diffère
// Options : `--readme <fichier>` et `--contract <fichier>` remplacent README.md et
// contracts/openapi.yaml du module (tests).
//
// Le contrôle tourne aussi dans les tests du backend (`backend/src/readme.spec.ts`, cible `test`).
// Lecture du YAML : paquet `yaml` (2.9.0), déjà dépendance de développement de `@estin/pfe-backend`
// (lu par `contract.spec.ts`), chargé depuis ce paquet : aucune dépendance nouvelle.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { parse } = createRequire(new URL('../backend/package.json', import.meta.url))('yaml');

/** Rôles de la plateforme (P1), dans l'ordre des colonnes. */
const ROLES = ['student', 'teacher', 'department-head', 'administration'];

/** Méthodes d'un « path item » OpenAPI 3 ; les opérations restent dans l'ordre du contrat. */
const METHODS = new Set(['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace']);

const MATRIX_BEGIN =
  '<!-- matrice-routes:debut (générée par tools/routes-matrix.mjs, ne pas modifier à la main) -->';
const MATRIX_END = '<!-- matrice-routes:fin -->';
const WRITE_COMMAND = 'node modules/pfe/tools/routes-matrix.mjs --write';

/** Cellules des rôles d'une opération ; erreur si `x-roles` est absent, vide ou inconnu. */
function roleCells(key, roles) {
  if (roles === 'public') return ROLES.map(() => 'public');
  if (!Array.isArray(roles) || roles.length === 0) {
    throw new Error(`${key} : x-roles doit valoir « public » ou une liste de rôles non vide.`);
  }
  const unknown = roles.filter((role) => !ROLES.includes(role));
  if (unknown.length > 0) throw new Error(`${key} : rôle(s) inconnu(s) ${unknown.join(', ')}.`);
  return ROLES.map((role) => (roles.includes(role) ? 'oui' : '—'));
}

/** Matrice Markdown : texte de la section du README, entouré de lignes vides. */
function routesMatrix(openapiText) {
  const rows = [];
  let publicCount = 0;
  for (const [path, item] of Object.entries(parse(openapiText)?.paths ?? {})) {
    for (const [method, operation] of Object.entries(item ?? {})) {
      if (!METHODS.has(method)) continue;
      const key = `${method.toUpperCase()} ${path}`;
      if (typeof operation?.operationId !== 'string') {
        throw new Error(`${key} : operationId absent.`);
      }
      const roles = operation['x-roles'];
      if (roles === 'public') publicCount += 1;
      const cells = [`\`${method.toUpperCase()}\``, `\`${path}\``, `\`${operation.operationId}\``];
      rows.push(`| ${[...cells, ...roleCells(key, roles)].join(' | ')} |`);
    }
  }
  return [
    '',
    `${rows.length} opérations (dont ${publicCount} publique${publicCount > 1 ? 's' : ''}), ` +
      'dans l’ordre de `contracts/openapi.yaml`.',
    '',
    `| Méthode | Chemin | operationId | ${ROLES.join(' | ')} |`,
    `|${'---|'.repeat(3 + ROLES.length)}`,
    ...rows,
    '',
    '',
  ].join('\n');
}

/** Bornes de la section générée (début du contenu, début du marqueur de fin), ou `null`. */
function sectionBounds(readmeText) {
  const begin = readmeText.indexOf(MATRIX_BEGIN);
  const end = readmeText.indexOf(MATRIX_END);
  const start = begin + MATRIX_BEGIN.length + 1;
  if (begin < 0 || end < start) {
    throw new Error(
      `README : marqueurs de la matrice absents ou dans le désordre (${MATRIX_BEGIN} … ${MATRIX_END}).`,
    );
  }
  return { start, end };
}

/** Valeur de l'option `--nom <valeur>`, sinon `fallback`. */
function option(args, name, fallback) {
  const index = args.indexOf(name);
  if (index < 0) return fallback;
  const value = args[index + 1];
  if (!value || value.startsWith('--')) throw new Error(`Option ${name} : fichier attendu.`);
  return value;
}

function main(args) {
  const readmeFile = option(
    args,
    '--readme',
    fileURLToPath(new URL('../README.md', import.meta.url)),
  );
  const contractFile = option(
    args,
    '--contract',
    fileURLToPath(new URL('../contracts/openapi.yaml', import.meta.url)),
  );
  const matrix = routesMatrix(readFileSync(contractFile, 'utf8'));
  if (!args.includes('--write') && !args.includes('--check')) {
    process.stdout.write(matrix);
    return;
  }

  const readme = readFileSync(readmeFile, 'utf8');
  const { start, end } = sectionBounds(readme);
  if (args.includes('--write')) {
    writeFileSync(readmeFile, readme.slice(0, start) + matrix + readme.slice(end));
    console.log('README : matrice routes × rôles régénérée.');
  } else if (readme.slice(start, end) === matrix) {
    console.log('README : matrice routes × rôles à jour.');
  } else {
    console.error(
      `README : la matrice routes × rôles ne correspond plus au contrat. Lancer « ${WRITE_COMMAND} ».`,
    );
    process.exitCode = 1;
  }
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
