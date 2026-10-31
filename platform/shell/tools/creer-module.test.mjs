// Vérifie le gabarit de module : `node --test platform/shell/tools/creer-module.test.mjs`
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { after, describe, it } from 'node:test';
import { createModule, names, validateId } from './creer-module.mjs';

const listFiles = (dir) =>
  readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    return statSync(path).isDirectory() ? listFiles(path) : [path];
  });

describe('pnpm module:creer', () => {
  const parentDir = mkdtempSync(join(tmpdir(), 'estin-gabarit-'));
  after(() => rmSync(parentDir, { recursive: true, force: true }));

  const target = createModule({
    id: 'emploi-du-temps',
    label: 'Emploi du temps',
    parentDir,
    register: false,
  });
  const files = listFiles(target).map((f) => relative(target, f).replaceAll('\\', '/'));

  it('remplace tous les marqueurs du gabarit', () => {
    for (const file of files) {
      assert.doesNotMatch(file, /__module__/, file);
      assert.doesNotMatch(
        readFileSync(join(target, file), 'utf8'),
        /__(module|Module|moduleCamel|MODULE_LABEL)__/,
        file,
      );
    }
  });

  it('produit un backend, un frontend, un contrat et un README', () => {
    for (const expected of [
      'README.md',
      'contracts/openapi.yaml',
      'backend/package.json',
      'backend/src/emploi-du-temps.module.ts',
      'backend/src/emploi-du-temps.controller.spec.ts',
      'backend/src/emploi-du-temps.service.spec.ts',
      'frontend/package.json',
      'frontend/src/index.ts',
      'frontend/src/module.spec.tsx',
    ]) {
      assert.ok(files.includes(expected), `${expected} manquant`);
    }
  });

  it('nomme et tague les paquets selon les conventions', () => {
    const backend = JSON.parse(readFileSync(join(target, 'backend/package.json'), 'utf8'));
    const frontend = JSON.parse(readFileSync(join(target, 'frontend/package.json'), 'utf8'));
    assert.equal(backend.name, '@estin/emploi-du-temps-backend');
    assert.equal(frontend.name, '@estin/emploi-du-temps-frontend');
    assert.deepEqual(backend.nx.tags, ['scope:module', 'scope:emploi-du-temps', 'type:backend']);
    assert.deepEqual(frontend.nx.tags, ['scope:module', 'scope:emploi-du-temps', 'type:frontend']);
    const controller = readFileSync(
      join(target, 'backend/src/emploi-du-temps.controller.ts'),
      'utf8',
    );
    assert.match(controller, /export class EmploiDuTempsController/);
    assert.match(controller, /@Controller\('emploi-du-temps'\)/);
  });

  it('refuse un identifiant invalide, réservé ou déjà pris', () => {
    assert.ok(validateId('Emploi_du_temps'));
    assert.ok(validateId('core-data'));
    assert.ok(validateId('connexion'));
    assert.equal(validateId('stages'), undefined);
    assert.throws(() =>
      createModule({ id: 'emploi-du-temps', label: 'x', parentDir, register: false }),
    );
  });

  it('dérive les noms de classes', () => {
    assert.deepEqual(names('emploi-du-temps'), {
      id: 'emploi-du-temps',
      pascal: 'EmploiDuTemps',
      camel: 'emploiDuTemps',
    });
  });
});
