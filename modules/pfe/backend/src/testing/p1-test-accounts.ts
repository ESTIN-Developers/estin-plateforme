import { TEST_ACCOUNTS, type TestAccountId } from '@estin/identity-auth/testing';

/**
 * Comptes de test de P1 (platform/identity/docs/comptes-de-test.md, v0.2), recopiés ici : les
 * seules personnes qui se connectent dans les jeux de données du module (loi 18-07). Les autres
 * étudiants du jeu de démonstration (candidatures, affectations) sont des étudiants fictifs de 3CS
 * du jeu de données de P2 (platform/core-data/data/students.json), sans compte (R46).
 */
export const P1_TEST_ACCOUNT_IDS = [
  'etu-0001',
  'etu-0083',
  'etu-0055',
  'ens-0002',
  'ens-0010',
  'ens-0018',
  'ens-0001',
  'ens-0009',
  'ens-0017',
  'adm-0001',
  'tst-0001',
] as const;

/**
 * Département d'un compte de test, lu chez P1 : ses codes changent avec la version du realm
 * (`dep-ia` en v0.2, `dep-0002` en v0.3), les tests ne les recopient donc pas.
 */
export const p1DepartmentId = (personId: TestAccountId): string | null =>
  TEST_ACCOUNTS.find((account) => account.personId === personId)?.departmentId ?? null;
