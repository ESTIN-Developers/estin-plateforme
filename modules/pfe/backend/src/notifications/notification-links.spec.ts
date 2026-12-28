import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { MODULE_PAGE_PATHS, NOTIFICATION_LINKS, isModulePageLink } from './notification-links.js';

const srcRoot = fileURLToPath(new URL('../', import.meta.url));

/** Liste unique des pages du module (contrat partagé avec le frontend). */
const MODULE_PAGES_FILE = new URL('../../../contracts/pages.json', import.meta.url);

/** Fichiers source du module (hors tests, client Prisma généré et outils de test). */
function sourceFiles(dir = srcRoot): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return entry.name === 'generated' || entry.name === 'testing' ? [] : sourceFiles(path);
    }
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts') ? [path] : [];
  });
}

/** Code sans ses commentaires (les commentaires citent des chemins `/pfe/…` en exemple). */
const withoutComments = (code: string) =>
  code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/** Tous les liens que les services peuvent écrire dans un avis. */
const everyLink = Object.entries(NOTIFICATION_LINKS).map(([name, link]) => [
  name,
  typeof link === 'function' ? link('PFE-2027-014') : link,
]);

describe('liens des avis (R40)', () => {
  it.each(everyLink)('%s mène à une page du module (%s)', (_name, link) => {
    expect(isModulePageLink(link)).toBe(true);
  });

  it('reconnaît les pages du module, paramètres compris', () => {
    for (const link of [
      '/pfe',
      '/pfe/',
      '/pfe/avis',
      '/pfe/etudiant/sujets/PFE-2027-014',
      '/pfe/enseignant/candidatures?sujet=PFE-2027-014',
      '/pfe/administration/soutenances/programmer/12',
    ]) {
      expect(isModulePageLink(link), link).toBe(true);
    }
    for (const link of [
      '/pfe/etudiant',
      '/pfe/enseignant',
      '/pfe/inconnue',
      '/pfe/etudiant/sujets/PFE-2027-014/historique',
      '/pfeetudiant/pfe',
      '/api/v1/pfe/notifications',
      'https://exemple.dz/pfe/avis',
    ]) {
      expect(isModulePageLink(link), link).toBe(false);
    }
  });

  it('suit exactement contracts/pages.json, la liste unique des pages (R41)', () => {
    // Le manifeste du frontend est vérifié sur le même fichier (module.spec.tsx du frontend).
    const pages: unknown = JSON.parse(readFileSync(MODULE_PAGES_FILE, 'utf8'));
    expect(MODULE_PAGE_PATHS).toEqual(pages);
    expect(new Set(MODULE_PAGE_PATHS).size).toBe(MODULE_PAGE_PATHS.length);
  });

  it('aucun service n’écrit un chemin /pfe en dur : tous passent par NOTIFICATION_LINKS', () => {
    const offenders = sourceFiles()
      .filter((file) => !file.endsWith('notification-links.ts'))
      .flatMap((file) => {
        const code = withoutComments(readFileSync(file, 'utf8'));
        return [...code.matchAll(/['"`]\/pfe(?=[/?'"`])[^'"`]*/g)].map(
          (match) => `${relative(srcRoot, file)} : ${match[0]}`,
        );
      });
    expect(offenders).toEqual([]);
  });

  it('chaque `link:` d’un avis vient de NOTIFICATION_LINKS', () => {
    const offenders = sourceFiles()
      .filter((file) => !relative(srcRoot, file).startsWith('notifications'))
      .flatMap((file) => {
        const code = withoutComments(readFileSync(file, 'utf8'));
        return [...code.matchAll(/\blink:\s*([^,\n}]+)/g)]
          .map((match) => (match[1] ?? '').trim())
          .filter((expression) => !expression.startsWith('NOTIFICATION_LINKS.'))
          .map((expression) => `${relative(srcRoot, file)} : link: ${expression}`);
      });
    expect(offenders).toEqual([]);
  });
});
