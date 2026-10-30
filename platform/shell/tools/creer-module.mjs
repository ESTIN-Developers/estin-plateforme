#!/usr/bin/env node
// Crée un module métier depuis le gabarit de P3 et le branche dans la coque.
//
//   pnpm module:creer <identifiant> "<Libellé du menu>"
//   pnpm module:creer emploi-du-temps "Emploi du temps"
//
// Options : --sans-branchement (ne modifie pas les registres de la coque),
//           --dossier <chemin> (dossier parent, par défaut modules/ ; utilisé par les tests).
import {
  cpSync,
  existsSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';

const workspaceRoot = resolve(import.meta.dirname, '../../..');
const templateDir = join(workspaceRoot, 'platform/shell/template/module');
const RESERVED = new Set([
  'identity',
  'core-data',
  'shell',
  'api',
  'auth',
  'module',
  'modules',
  'connexion',
]);

export const registries = {
  backend: join(workspaceRoot, 'platform/shell/api/src/modules.ts'),
  frontend: join(workspaceRoot, 'platform/shell/web/src/modules.ts'),
};

export function names(id) {
  const pascal = id
    .split('-')
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join('');
  return { id, pascal, camel: pascal[0].toLowerCase() + pascal.slice(1) };
}

export function validateId(id) {
  if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(id ?? '')) {
    return "L'identifiant doit être en kebab-case, sans accent : ex. « stages », « emploi-du-temps ».";
  }
  if (RESERVED.has(id)) return `« ${id} » est réservé à la plateforme.`;
  return undefined;
}

function replaceTokens(text, n, label) {
  return text
    .replaceAll('__MODULE_LABEL__', label)
    .replaceAll('__moduleCamel__', n.camel)
    .replaceAll('__Module__', n.pascal)
    .replaceAll('__module__', n.id);
}

function walk(dir, visit) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) walk(path, visit);
    visit(path);
  }
}

/** Ajoute une ligne avant un marqueur `// estin:<nom>` d'un registre de la coque. */
function insertBefore(file, marker, line) {
  const content = readFileSync(file, 'utf8');
  if (content.includes(line)) return false;
  const index = content.indexOf(marker);
  if (index === -1) throw new Error(`Marqueur « ${marker} » introuvable dans ${file}`);
  const lineStart = content.lastIndexOf('\n', index) + 1;
  const indent = content.slice(lineStart, index);
  writeFileSync(
    file,
    content.slice(0, lineStart) + indent + line + '\n' + content.slice(lineStart),
  );
  return true;
}

/** Déclare le paquet du module comme dépendance de l'application hôte (lien pnpm workspace). */
function addDependency(packageJsonFile, name) {
  const pkg = JSON.parse(readFileSync(packageJsonFile, 'utf8'));
  pkg.dependencies = Object.fromEntries(
    Object.entries({ ...pkg.dependencies, [name]: 'workspace:*' }).sort(([a], [b]) =>
      a.localeCompare(b),
    ),
  );
  writeFileSync(packageJsonFile, JSON.stringify(pkg, null, 2) + '\n');
}

export function registerModule(n) {
  addDependency(join(workspaceRoot, 'platform/shell/api/package.json'), `@estin/${n.id}-backend`);
  addDependency(join(workspaceRoot, 'platform/shell/web/package.json'), `@estin/${n.id}-frontend`);
  insertBefore(
    registries.backend,
    '// estin:module-imports',
    `import { ${n.pascal}Module } from '@estin/${n.id}-backend';`,
  );
  insertBefore(registries.backend, '// estin:module-list', `${n.pascal}Module,`);
  insertBefore(
    registries.frontend,
    '// estin:module-imports',
    `import { ${n.camel}Module } from '@estin/${n.id}-frontend';`,
  );
  insertBefore(registries.frontend, '// estin:module-list', `${n.camel}Module,`);
}

export function createModule({
  id,
  label,
  parentDir = join(workspaceRoot, 'modules'),
  register = true,
}) {
  const error = validateId(id);
  if (error) throw new Error(error);
  if (!label?.trim()) throw new Error('Le libellé du module est obligatoire.');

  const target = join(parentDir, id);
  if (existsSync(target))
    throw new Error(`Le dossier ${relative(workspaceRoot, target)} existe déjà.`);

  const n = names(id);
  cpSync(templateDir, target, { recursive: true });
  walk(target, (path) => {
    if (statSync(path).isFile()) {
      writeFileSync(path, replaceTokens(readFileSync(path, 'utf8'), n, label.trim()));
    }
    const base = basename(path);
    if (base.includes('__module__')) {
      renameSync(path, join(dirname(path), base.replaceAll('__module__', id)));
    }
  });
  if (register) registerModule(n);
  return target;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  const args = process.argv.slice(2);
  const register = !args.includes('--sans-branchement');
  let parentDir;
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--dossier') parentDir = resolve(args[++i]);
    else if (!args[i].startsWith('--')) positional.push(args[i]);
  }
  const [id, label] = positional;

  try {
    const target = createModule({ id, label, parentDir, register });
    console.log(`Module créé : ${relative(workspaceRoot, target)}`);
    if (register) {
      console.log(
        'Branché dans la coque : platform/shell/{api,web}/src/modules.ts et platform/shell/{api,web}/package.json',
      );
    }
    console.log(`
Étapes suivantes :
  1. pnpm install
  2. pnpm nx run-many -t lint test build
  3. pnpm dev   → http://localhost:3000/${id}
  4. Ajouter une ligne pour /modules/${id}/ dans .github/CODEOWNERS (dans la même PR).
Guide complet : platform/shell/docs/guide-integration-module.md`);
  } catch (e) {
    console.error(`Erreur : ${e.message}`);
    console.error('Usage : pnpm module:creer <identifiant> "<Libellé du menu>"');
    process.exit(1);
  }
}
