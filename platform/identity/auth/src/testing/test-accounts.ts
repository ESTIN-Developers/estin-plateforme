import type { PlatformRole } from '../roles.js';

export interface TestAccount {
  personId: string;
  roles: readonly PlatformRole[];
  departmentId: string | null;
  firstName: string;
  lastName: string;
  email: string;
}

/**
 * Comptes de test du realm de développement (platform/identity/docs/comptes-de-test.md),
 * personnes du référentiel de P2. Un test vérifie l'égalité avec keycloak/import/realm-estin-dev.json.
 */
export const TEST_ACCOUNTS = [
  {
    personId: 'etu-0001',
    roles: ['student'],
    departmentId: 'dep-0001',
    firstName: 'Idir',
    lastName: 'Boukhalfa',
    email: 'idir.boukhalfa@etu.estin.test',
  },
  {
    personId: 'etu-0083',
    roles: ['student'],
    departmentId: 'dep-0002',
    firstName: 'Karim',
    lastName: 'Ouali',
    email: 'karim.ouali@etu.estin.test',
  },
  {
    personId: 'etu-0055',
    roles: ['student'],
    departmentId: 'dep-0003',
    firstName: 'Nassim',
    lastName: 'Mansouri',
    email: 'nassim.mansouri@etu.estin.test',
  },
  {
    personId: 'ens-0002',
    roles: ['teacher'],
    departmentId: 'dep-0001',
    firstName: 'Rayan',
    lastName: 'Yahiaoui',
    email: 'rayan.yahiaoui@estin.test',
  },
  {
    personId: 'ens-0010',
    roles: ['teacher'],
    departmentId: 'dep-0002',
    firstName: 'Meriem',
    lastName: 'Lounis',
    email: 'meriem.lounis@estin.test',
  },
  {
    personId: 'ens-0018',
    roles: ['teacher'],
    departmentId: 'dep-0003',
    firstName: 'Lina',
    lastName: 'Boukhalfa',
    email: 'lina.boukhalfa@estin.test',
  },
  {
    personId: 'ens-0001',
    roles: ['teacher', 'department-head'],
    departmentId: 'dep-0001',
    firstName: 'Amina',
    lastName: 'Ferhat',
    email: 'amina.ferhat@estin.test',
  },
  {
    personId: 'ens-0009',
    roles: ['teacher', 'department-head'],
    departmentId: 'dep-0002',
    firstName: 'Idir',
    lastName: 'Saidi',
    email: 'idir.saidi@estin.test',
  },
  {
    personId: 'ens-0017',
    roles: ['teacher', 'department-head'],
    departmentId: 'dep-0003',
    firstName: 'Yasmine',
    lastName: 'Cherif',
    email: 'yasmine.cherif@estin.test',
  },
  {
    personId: 'adm-0001',
    roles: ['administration'],
    departmentId: null,
    firstName: 'Sofiane',
    lastName: 'Test-Scolarite',
    email: 'adm-0001@estin.test',
  },
  {
    personId: 'tst-0001',
    roles: [],
    departmentId: null,
    firstName: 'Compte',
    lastName: 'Sans-Role',
    email: 'tst-0001@estin.test',
  },
] as const satisfies readonly TestAccount[];

export type TestAccountId = (typeof TEST_ACCOUNTS)[number]['personId'];
