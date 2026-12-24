import type { PlatformRole } from '@estin/identity-core';
import type { Account, AssignableRole } from './account.js';

export interface NewAccount {
  personId: string;
  firstName: string;
  lastName: string;
  email: string;
  role: AssignableRole;
  departmentId: string | null;
  /** Mot de passe provisoire : à changer à la première connexion. */
  temporaryPassword: string;
}

export interface AccountChanges {
  firstName?: string;
  lastName?: string;
  email?: string;
  /** Remplace le rôle principal ; les autres rôles (ex. `department-head`) sont conservés. */
  role?: AssignableRole;
  enabled?: boolean;
}

/**
 * Annuaire des comptes : le seul endroit où sont stockés comptes et mots de passe est Keycloak
 * (`KeycloakAccountDirectory`). Les tests utilisent `InMemoryAccountDirectory`.
 */
export interface AccountDirectory {
  /** Recherche (nom, prénom, adresse) paginée par décalage. */
  list(query: { search: string; offset: number; limit: number }): Promise<{
    items: Account[];
    total: number;
  }>;
  findByPersonId(personId: string): Promise<Account | undefined>;
  findByEmail(email: string): Promise<Account | undefined>;
  /** Lève `AccountConflictError` si l'identifiant ou l'adresse existe déjà. */
  create(account: NewAccount): Promise<Account>;
  /** Lève `AccountConflictError` si la nouvelle adresse est déjà prise. */
  update(personId: string, changes: AccountChanges): Promise<Account>;
  /**
   * Remplace l'ensemble des rôles applicatifs du compte (A1-03). Les autres mappings Keycloak
   * (rôles de realm, autres clients, rôles inconnus du client applicatif) sont conservés.
   */
  setRoles(personId: string, roles: readonly PlatformRole[]): Promise<Account>;
  /** Nombre de comptes actifs (activés et rattachés à une personne) portant ce rôle. */
  countEnabledAccountsWithRole(role: PlatformRole): Promise<number>;
  /** Met fin à toutes les sessions du compte (jetons de rafraîchissement inutilisables). */
  endSessions(personId: string): Promise<void>;
}

export const ACCOUNT_DIRECTORY = Symbol('ACCOUNT_DIRECTORY');

/** Identifiant ou adresse déjà utilisé. */
export class AccountConflictError extends Error {
  override name = 'AccountConflictError';

  constructor(readonly field: 'personId' | 'email') {
    super(`Valeur déjà utilisée : ${field}`);
  }
}

/** Compte introuvable. */
export class AccountNotFoundError extends Error {
  override name = 'AccountNotFoundError';
}

/** Keycloak injoignable, mal configuré ou en erreur. */
export class DirectoryUnavailableError extends Error {
  override name = 'DirectoryUnavailableError';
}
