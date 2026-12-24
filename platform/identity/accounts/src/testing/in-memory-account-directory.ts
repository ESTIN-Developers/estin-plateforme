import { canonicalRoles, type PlatformRole } from '@estin/identity-core';
import { ASSIGNABLE_ROLES, primaryRole, type Account } from '../account.js';
import {
  AccountConflictError,
  AccountNotFoundError,
  type AccountChanges,
  type AccountDirectory,
  type NewAccount,
} from '../account-directory.js';

export interface StoredAccount extends Account {
  /** Pour vérifier dans les tests qu'un mot de passe provisoire a bien été posé. */
  temporaryPassword?: string;
  /** Nombre de fins de session demandées. */
  sessionsEnded: number;
}

/**
 * Annuaire en mémoire, même comportement que Keycloak pour les règles d'unicité et de rôles.
 * Pour les tests d'intégration des équipes qui consomment l'API des comptes.
 */
export class InMemoryAccountDirectory implements AccountDirectory {
  readonly accounts = new Map<string, StoredAccount>();

  constructor(seed: Partial<Account>[] = []) {
    for (const partial of seed) {
      const roles = (partial.roles ?? []) as PlatformRole[];
      const account: StoredAccount = {
        personId: partial.personId ?? 'etu-0000',
        firstName: partial.firstName ?? 'Prénom',
        lastName: partial.lastName ?? 'Nom',
        email: partial.email ?? `${partial.personId}@estin.dz`,
        roles,
        role: primaryRole(roles),
        departmentId: partial.departmentId ?? null,
        enabled: partial.enabled ?? true,
        passwordChangeRequired: partial.passwordChangeRequired ?? false,
        createdAt: partial.createdAt ?? '2026-09-01T08:00:00.000Z',
        sessionsEnded: 0,
      };
      this.accounts.set(account.personId, account);
    }
  }

  async list({ search, offset, limit }: { search: string; offset: number; limit: number }) {
    const needle = search.toLowerCase();
    const matches = [...this.accounts.values()]
      .filter(
        (a) =>
          needle === '' ||
          [a.firstName, a.lastName, a.email, `${a.firstName} ${a.lastName}`].some((v) =>
            v.toLowerCase().includes(needle),
          ),
      )
      .sort((a, b) => a.personId.localeCompare(b.personId));
    return { items: matches.slice(offset, offset + limit).map(strip), total: matches.length };
  }

  async findByPersonId(personId: string) {
    const account = this.accounts.get(personId);
    return account && strip(account);
  }

  async findByEmail(email: string) {
    const account = [...this.accounts.values()].find((a) => a.email === email.toLowerCase());
    return account && strip(account);
  }

  async create(input: NewAccount) {
    if (this.accounts.has(input.personId)) throw new AccountConflictError('personId');
    if (await this.findByEmail(input.email)) throw new AccountConflictError('email');
    const account: StoredAccount = {
      personId: input.personId,
      firstName: input.firstName,
      lastName: input.lastName,
      email: input.email,
      roles: [input.role],
      role: input.role,
      departmentId: input.departmentId,
      enabled: true,
      passwordChangeRequired: true,
      createdAt: new Date().toISOString(),
      temporaryPassword: input.temporaryPassword,
      sessionsEnded: 0,
    };
    this.accounts.set(account.personId, account);
    return strip(account);
  }

  async update(personId: string, changes: AccountChanges) {
    const account = this.accounts.get(personId);
    if (!account) throw new AccountNotFoundError(personId);
    if (changes.email && changes.email !== account.email) {
      const other = await this.findByEmail(changes.email);
      if (other) throw new AccountConflictError('email');
    }
    if (changes.firstName !== undefined) account.firstName = changes.firstName;
    if (changes.lastName !== undefined) account.lastName = changes.lastName;
    if (changes.email !== undefined) account.email = changes.email;
    if (changes.enabled !== undefined) account.enabled = changes.enabled;
    if (changes.role !== undefined) {
      account.roles = canonicalRoles([
        ...account.roles.filter((r) => !(ASSIGNABLE_ROLES as readonly string[]).includes(r)),
        changes.role,
        ...(account.roles.includes('department-head') && changes.role !== 'teacher'
          ? (['teacher'] as const)
          : []),
      ]);
      account.role = primaryRole(account.roles);
    }
    return strip(account);
  }

  async setRoles(personId: string, roles: readonly PlatformRole[]) {
    const account = this.accounts.get(personId);
    if (!account) throw new AccountNotFoundError(personId);
    account.roles = canonicalRoles(roles);
    account.role = primaryRole(account.roles);
    return strip(account);
  }

  async countEnabledAccountsWithRole(role: PlatformRole) {
    return [...this.accounts.values()].filter(
      (account) => account.enabled && account.roles.includes(role),
    ).length;
  }

  async endSessions(personId: string) {
    const account = this.accounts.get(personId);
    if (!account) throw new AccountNotFoundError(personId);
    account.sessionsEnded += 1;
  }
}

function strip(account: StoredAccount): Account {
  const { temporaryPassword: _password, sessionsEnded: _sessions, ...rest } = account;
  return { ...rest, roles: [...rest.roles] };
}
