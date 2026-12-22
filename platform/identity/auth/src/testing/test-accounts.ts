import type { PlatformRole } from '@estin/identity-core';

export interface TestAccount {
  personId: string;
  roles: readonly PlatformRole[];
  departmentId: string | null;
  firstName: string;
  lastName: string;
  /** Adresse de connexion : toujours `<personId>@estin.dz`. */
  email: string;
  /** `false` : compte désactivé dans le realm (Keycloak refuse la connexion). */
  enabled?: false;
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
    email: 'etu-0001@estin.dz',
  },
  {
    personId: 'etu-0083',
    roles: ['student'],
    departmentId: 'dep-0002',
    firstName: 'Karim',
    lastName: 'Ouali',
    email: 'etu-0083@estin.dz',
  },
  {
    personId: 'etu-0055',
    roles: ['student'],
    departmentId: 'dep-0003',
    firstName: 'Nassim',
    lastName: 'Mansouri',
    email: 'etu-0055@estin.dz',
  },
  {
    personId: 'ens-0002',
    roles: ['teacher'],
    departmentId: 'dep-0001',
    firstName: 'Rayan',
    lastName: 'Yahiaoui',
    email: 'ens-0002@estin.dz',
  },
  {
    personId: 'ens-0010',
    roles: ['teacher'],
    departmentId: 'dep-0002',
    firstName: 'Meriem',
    lastName: 'Lounis',
    email: 'ens-0010@estin.dz',
  },
  {
    personId: 'ens-0018',
    roles: ['teacher'],
    departmentId: 'dep-0003',
    firstName: 'Lina',
    lastName: 'Boukhalfa',
    email: 'ens-0018@estin.dz',
  },
  {
    personId: 'ens-0001',
    roles: ['teacher', 'department-head'],
    departmentId: 'dep-0001',
    firstName: 'Amina',
    lastName: 'Ferhat',
    email: 'ens-0001@estin.dz',
  },
  {
    personId: 'ens-0009',
    roles: ['teacher', 'department-head'],
    departmentId: 'dep-0002',
    firstName: 'Idir',
    lastName: 'Saidi',
    email: 'ens-0009@estin.dz',
  },
  {
    personId: 'ens-0017',
    roles: ['teacher', 'department-head'],
    departmentId: 'dep-0003',
    firstName: 'Yasmine',
    lastName: 'Cherif',
    email: 'ens-0017@estin.dz',
  },
  {
    personId: 'adm-0001',
    roles: ['administration'],
    departmentId: null,
    firstName: 'Sofiane',
    lastName: 'Test-Scolarite',
    email: 'adm-0001@estin.dz',
  },
  {
    personId: 'tst-0001',
    roles: [],
    departmentId: null,
    firstName: 'Compte',
    lastName: 'Sans-Role',
    email: 'tst-0001@estin.dz',
  },
  {
    personId: 'tst-0002',
    roles: ['student'],
    departmentId: null,
    firstName: 'Compte',
    lastName: 'Desactive',
    email: 'tst-0002@estin.dz',
    enabled: false,
  },
] as const satisfies readonly TestAccount[];

export type TestAccountId = (typeof TEST_ACCOUNTS)[number]['personId'];
