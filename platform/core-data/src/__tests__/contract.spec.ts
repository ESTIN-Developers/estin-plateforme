import { describe, expect, it } from 'vitest';
import { CORE_DATA_ID_PATTERNS } from '../index.js';
import { readData, runScript, schemaErrors } from './helpers.js';

describe('contrat du référentiel', () => {
  it('le contrat publié et les types générés sont à jour avec la source', () => {
    expect(() => runScript('scripts/generate-contract.mjs', '--check')).not.toThrow();
  });

  it('le schéma Error est celui de P3 (format commun)', () => {
    expect(
      schemaErrors('Error', {
        code: 'RESOURCE_NOT_FOUND',
        message: 'x',
        detail: { id: 'etu-9999' },
      }),
    ).toEqual([]);
    expect(schemaErrors('Error', { code: 'VALIDATION_FAILED', message: 'x' })).not.toEqual([]);
    expect(schemaErrors('Error', { code: 'NOT_FOUND', message: 'x', stack: '…' })).not.toEqual([]);
  });
});

describe('jeu de données fictives', () => {
  it('est cohérent (unicité, références, domaines fictifs)', () => {
    expect(runScript('scripts/check-data.mjs')).toContain('Jeu de données cohérent');
  });

  const sets = [
    ['students', 'Student', CORE_DATA_ID_PATTERNS.student],
    ['teachers', 'Teacher', CORE_DATA_ID_PATTERNS.teacher],
    ['departments', 'Department', CORE_DATA_ID_PATTERNS.department],
    ['academic-years', 'AcademicYear', CORE_DATA_ID_PATTERNS.academicYear],
    ['cohorts', 'Cohort', CORE_DATA_ID_PATTERNS.cohort],
    ['rooms', 'Room', CORE_DATA_ID_PATTERNS.room],
  ] as const;

  it.each(sets)('chaque fiche de %s est conforme au schéma %s', (file, schema, pattern) => {
    const records = readData<{ id: string }>(file);
    expect(records.length).toBeGreaterThan(0);
    for (const record of records) {
      expect(record.id).toMatch(pattern);
      expect(schemaErrors(schema, record), record.id).toEqual([]);
    }
  });

  it('contient les personnes et départements des comptes de test de P1', () => {
    const ids = new Set(
      [...readData('students'), ...readData('teachers'), ...readData('departments')].map(
        (x) => x.id,
      ),
    );
    for (const id of [
      'etu-0001',
      'etu-0002',
      'ens-0001',
      'ens-0002',
      'ens-0003',
      'ens-0004',
      'dep-0001',
      'dep-0002',
    ]) {
      expect(ids.has(id), id).toBe(true);
    }
  });
});
