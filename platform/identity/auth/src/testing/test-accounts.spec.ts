import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { TEST_ACCOUNTS } from './test-accounts.js';

const keycloakDir = fileURLToPath(new URL('../../../keycloak/', import.meta.url));

interface RealmUser {
  username: string;
  enabled: boolean;
  email: string;
  firstName: string;
  lastName: string;
  attributes?: { person_id: string[]; department_id?: string[] };
  clientRoles?: { 'estin-api'?: string[] };
}

describe('comptes de test', () => {
  it('le realm exporté est à jour et aligné sur le référentiel de P2', () => {
    // Échoue si un compte n'existe plus chez P2 ou si l'export n'a pas été régénéré.
    execFileSync(process.execPath, [`${keycloakDir}generate-realm.mjs`, '--check'], {
      stdio: 'pipe',
    });
  });

  it('TEST_ACCOUNTS correspond exactement aux utilisateurs du realm', () => {
    const realm = JSON.parse(readFileSync(`${keycloakDir}import/realm-estin-dev.json`, 'utf8')) as {
      users: RealmUser[];
    };
    // Les comptes techniques (compte de service de l'API des comptes) n'ont pas de person_id.
    const fromRealm = realm.users
      .filter((u) => u.attributes?.person_id)
      .map((u) => ({
        personId: u.attributes?.person_id[0],
        roles: u.clientRoles?.['estin-api'] ?? [],
        departmentId: u.attributes?.department_id?.[0] ?? null,
        firstName: u.firstName,
        lastName: u.lastName,
        email: u.email,
        ...(u.enabled ? {} : { enabled: false }),
      }));
    expect(TEST_ACCOUNTS).toEqual(fromRealm);
  });
});
