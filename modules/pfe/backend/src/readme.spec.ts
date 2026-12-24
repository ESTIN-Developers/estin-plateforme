import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { afterAll, describe, expect, it, vi } from 'vitest';

/**
 * La fiche du module (`modules/pfe/README.md`) ne dérive pas du code :
 * - la matrice routes × rôles est celle que `tools/routes-matrix.mjs` génère depuis
 *   `contracts/openapi.yaml` (`x-roles`), à l'octet près ;
 * - le tableau des pages cite exactement les chemins de `contracts/pages.json`.
 * README.md et tools/ sont des entrées Nx de la cible `test` : les modifier relance ce test.
 * Le générateur est un script autonome (hors des paquets) : il est lancé comme en ligne de commande.
 */

const MODULE_ROOT = new URL('../../', import.meta.url);
const TOOL = fileURLToPath(new URL('tools/routes-matrix.mjs', MODULE_ROOT));
const README_FILE = fileURLToPath(new URL('README.md', MODULE_ROOT));
const CONTRACT_FILE = fileURLToPath(new URL('contracts/openapi.yaml', MODULE_ROOT));
const README = readFileSync(README_FILE, 'utf8');
const PAGES = JSON.parse(
  readFileSync(new URL('contracts/pages.json', MODULE_ROOT), 'utf8'),
) as string[];

const BEGIN =
  '<!-- matrice-routes:debut (générée par tools/routes-matrix.mjs, ne pas modifier à la main) -->';
const END = '<!-- matrice-routes:fin -->';

/** Contrat minimal : une route publique et une route réservée à l'administration. */
const MINI_CONTRACT = `
openapi: 3.1.0
paths:
  /api/v1/pfe/health:
    get:
      operationId: getHealth
      x-roles: public
  /api/v1/pfe/things/{id}:
    parameters: []
    patch:
      operationId: updateThing
      x-roles: [administration]
`;
const MINI_MATRIX = [
  '',
  '2 opérations (dont 1 publique), dans l’ordre de `contracts/openapi.yaml`.',
  '',
  '| Méthode | Chemin | operationId | student | teacher | department-head | administration |',
  '|---|---|---|---|---|---|---|',
  '| `GET` | `/api/v1/pfe/health` | `getHealth` | public | public | public | public |',
  '| `PATCH` | `/api/v1/pfe/things/{id}` | `updateThing` | — | — | — | oui |',
  '',
  '',
].join('\n');

const tmp = mkdtempSync(join(tmpdir(), 'pfe-readme-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

let fileCount = 0;
/** Écrit `content` dans un fichier temporaire et renvoie son chemin. */
const tmpFile = (content: string) => {
  const file = join(tmp, `fichier-${(fileCount += 1)}`);
  writeFileSync(file, content);
  return file;
};

const run = (...args: string[]) => {
  const { status, stdout, stderr } = spawnSync(process.execPath, [TOOL, ...args], {
    encoding: 'utf8',
  });
  return { status, stdout, stderr };
};

// Chaque cas lance un ou plusieurs processus Node : les 5 s par défaut ne suffisent pas sous Windows.
vi.setConfig({ testTimeout: 30_000 });

const ROW = (line: string) => line.startsWith('| `');

describe('tools/routes-matrix.mjs', () => {
  const contract = tmpFile(MINI_CONTRACT);

  it('affiche une ligne par opération, dans l’ordre du contrat, rôles en colonnes', () => {
    expect(run('--contract', contract)).toEqual({ status: 0, stdout: MINI_MATRIX, stderr: '' });
  });

  it('refuse une opération sans operationId, sans x-roles ou avec un rôle inconnu', () => {
    const op = (body: string) => tmpFile(`paths:\n  /api/v1/pfe/x:\n    get:\n${body}`);
    const cases: [string, RegExp][] = [
      ['      x-roles: [student]\n', /GET \/api\/v1\/pfe\/x : operationId absent/],
      ['      operationId: getX\n', /x-roles doit valoir/],
      ['      operationId: getX\n      x-roles: []\n', /x-roles doit valoir/],
      ['      operationId: getX\n      x-roles: [student, dean]\n', /rôle\(s\) inconnu\(s\) dean/],
    ];
    for (const [body, message] of cases) {
      const result = run('--contract', op(body));
      expect(result.status).toBe(1);
      expect(result.stderr).toMatch(message);
    }
  });

  it('--write remplace la section entre les marqueurs et rien d’autre', () => {
    const readme = tmpFile(`# Titre\n\navant\n\n${BEGIN}\nancienne\n${END}\n\naprès\n`);
    expect(run('--write', '--readme', readme, '--contract', contract).status).toBe(0);
    expect(readFileSync(readme, 'utf8')).toBe(
      `# Titre\n\navant\n\n${BEGIN}\n${MINI_MATRIX}${END}\n\naprès\n`,
    );
  });

  describe('--check', () => {
    const current = `# Fiche\n\n${BEGIN}\n${MINI_MATRIX}${END}\n\nSuite\n`;

    it('réussit si la section est exactement la matrice générée', () => {
      const result = run('--check', '--readme', tmpFile(current), '--contract', contract);
      expect(result).toEqual({
        status: 0,
        stdout: 'README : matrice routes × rôles à jour.\n',
        stderr: '',
      });
    });

    it('échoue si une cellule de la section a été modifiée à la main', () => {
      const edited = current.replace('| — | — | — | oui |', '| — | — | oui | oui |');
      expect(edited).not.toBe(current);
      const result = run('--check', '--readme', tmpFile(edited), '--contract', contract);
      expect(result.status).toBe(1);
      expect(result.stderr).toMatch(/ne correspond plus au contrat.*--write/);
    });

    it('échoue si le contrat a changé depuis la dernière génération', () => {
      const result = run('--check', '--readme', tmpFile(current), '--contract', CONTRACT_FILE);
      expect(result.status).toBe(1);
      expect(result.stderr).toMatch(/ne correspond plus au contrat/);
    });

    it('échoue si les marqueurs manquent ou sont dans le désordre', () => {
      for (const readme of ['# Sans matrice\n', `${END}\n${BEGIN}\n`]) {
        const result = run('--check', '--readme', tmpFile(readme), '--contract', contract);
        expect(result.status).toBe(1);
        expect(result.stderr).toMatch(/marqueurs de la matrice absents ou dans le désordre/);
      }
    });
  });
});

describe('README.md du module', () => {
  it('contient la matrice générée depuis contracts/openapi.yaml (--check)', () => {
    expect(run('--check')).toEqual({
      status: 0,
      stdout: 'README : matrice routes × rôles à jour.\n',
      stderr: '',
    });
  });

  it('a une ligne par opération du contrat (64)', () => {
    const contract = parse(readFileSync(CONTRACT_FILE, 'utf8')) as {
      paths: Record<string, Record<string, unknown>>;
    };
    const operations = Object.values(contract.paths).flatMap((item) =>
      Object.keys(item).filter((key) => /^(get|put|post|delete|patch)$/.test(key)),
    );
    const section = README.slice(README.indexOf(BEGIN), README.indexOf(END));
    expect(operations).toHaveLength(64);
    expect(section.split('\n').filter(ROW)).toHaveLength(operations.length);
  });

  it('cite exactement les pages de contracts/pages.json, une fois chacune', () => {
    const start = README.indexOf('\n## Pages');
    const end = README.indexOf('\n## ', start + 1);
    expect(start).toBeGreaterThan(-1);
    const cited = README.slice(start, end)
      .split('\n')
      .filter(ROW)
      .map((line) => /^\| `\/pfe\/?([^`]*)`/.exec(line)?.[1]);
    expect(cited).toEqual(PAGES);
  });
});
