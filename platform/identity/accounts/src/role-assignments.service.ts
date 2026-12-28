import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  canonicalRoles,
  getRoleCatalog,
  type AuthenticatedUser,
  type PlatformRole,
  type RoleDefinition,
} from '@estin/identity-core';
import { ErrorCode } from '@estin/shell-errors';
import { ApiException } from '@estin/shell-nest';
import type { ActionContext } from './action-context.js';
import {
  ACCOUNT_DIRECTORY,
  AccountNotFoundError,
  DirectoryUnavailableError,
  type AccountDirectory,
} from './account-directory.js';
import { AccountMutationLock } from './account-mutation-lock.js';
import { ACCOUNT_AUDIT_SINK, type AccountAuditSink } from './audit.js';
import {
  DEPARTMENT_AUTHORITY,
  DepartmentUnavailableError,
  type DepartmentAuthority,
} from './department-authority.js';
import { IdentityErrorCode } from './error-codes.js';

export const ROLE_MUTATION_LOCK_KEY = 'identity:role-mutations';

/** Rôles d'un compte, dans l'ordre canonique du contrat. */
export interface AccountRoles {
  personId: string;
  roles: PlatformRole[];
}

/** Catalogue des rôles et permissions déduites (lecture seule). */
export interface RoleCatalogView {
  roles: readonly RoleDefinition[];
}

/**
 * Attribution des rôles (A1-03). Les permissions ne sont jamais stockées : elles découlent des
 * rôles. Keycloak reste la source de vérité des attributions ; P2 celle des départements.
 */
@Injectable()
export class RoleAssignmentsService {
  private readonly logger = new Logger('IdentityRoles');

  constructor(
    @Inject(ACCOUNT_DIRECTORY) private readonly directory: AccountDirectory,
    @Inject(DEPARTMENT_AUTHORITY) private readonly departments: DepartmentAuthority,
    @Inject(ACCOUNT_AUDIT_SINK) private readonly audit: AccountAuditSink,
    @Inject(AccountMutationLock) private readonly lock: AccountMutationLock,
  ) {}

  getCatalog(): RoleCatalogView {
    return { roles: getRoleCatalog() };
  }

  async getRoles(personId: string, context: ActionContext): Promise<AccountRoles> {
    const account = await this.findAccount(personId);
    if (!hasRole(context.actor, 'administration')) {
      if (!hasRole(context.actor, 'department-head') || !context.actor.departmentId) {
        throw forbiddenScope();
      }
      const target = await this.lookupDepartment(personId, context.accessToken);
      if (!target.departmentId || target.departmentId !== context.actor.departmentId) {
        throw forbiddenScope();
      }
    }
    return { personId, roles: canonicalRoles(account.roles) };
  }

  async replaceRoles(
    personId: string,
    roles: readonly PlatformRole[],
    context: ActionContext,
  ): Promise<AccountRoles> {
    if (!hasRole(context.actor, 'administration')) {
      throw forbiddenScope();
    }
    return this.lock.runExclusive(ROLE_MUTATION_LOCK_KEY, () =>
      this.replaceRolesLocked(personId, roles, context),
    );
  }

  /** Version déjà sous verrou global : utilisée par la mise à jour historique d'un compte. */
  async replaceRolesLocked(
    personId: string,
    roles: readonly PlatformRole[],
    context: ActionContext,
    options: { audit?: boolean } = {},
  ): Promise<AccountRoles> {
    const account = await this.findAccount(personId);
    const current = canonicalRoles(account.roles);
    const desired = canonicalRoles(roles);

    if (desired.includes('department-head') && !desired.includes('teacher')) {
      throw new ApiException(
        422,
        IdentityErrorCode.ROLE_COMBINATION_INVALID,
        'Le rôle « chef de département » exige aussi le rôle « enseignant ».',
      );
    }

    // Vérifié uniquement quand le rôle n'est pas déjà attribué : une panne P2 ne bloque pas
    // la conservation d'un rôle existant, mais toute nouvelle attribution échoue fermée.
    if (desired.includes('department-head') && !current.includes('department-head')) {
      const affiliation = await this.lookupDepartment(personId, context.accessToken);
      if (
        !affiliation.isDepartmentHead ||
        !affiliation.departmentId ||
        affiliation.departmentId !== account.departmentId
      ) {
        throw new ApiException(
          422,
          IdentityErrorCode.HEAD_MISMATCH,
          "Cette personne n'est pas le chef de son département dans le référentiel.",
        );
      }
    }

    if (
      personId === context.actor.personId &&
      current.includes('administration') &&
      !desired.includes('administration')
    ) {
      throw new ApiException(
        409,
        IdentityErrorCode.SELF_DEMOTION,
        "Vous ne pouvez pas retirer votre propre rôle d'administration.",
      );
    }

    if (current.includes('administration') && !desired.includes('administration')) {
      const enabledAdmins = await this.call(() =>
        this.directory.countEnabledAccountsWithRole('administration'),
      );
      if (enabledAdmins <= 1) {
        throw new ApiException(
          409,
          IdentityErrorCode.LAST_ADMIN,
          'Impossible de retirer le rôle du dernier administrateur actif.',
        );
      }
    }

    if (sameRoles(current, desired)) {
      return { personId, roles: current };
    }

    await this.call(() => this.directory.setRoles(personId, desired));
    await this.call(() => this.directory.endSessions(personId));
    if (options.audit !== false) {
      await this.record(personId, context, current, desired);
    }
    return { personId, roles: desired };
  }

  /** À appeler sous verrou global avant de désactiver un compte administrateur. */
  async assertCanDeactivateLocked(personId: string, roles: readonly PlatformRole[]): Promise<void> {
    if (!canonicalRoles(roles).includes('administration')) return;
    const enabledAdmins = await this.call(() =>
      this.directory.countEnabledAccountsWithRole('administration'),
    );
    if (enabledAdmins <= 1) {
      throw new ApiException(
        409,
        IdentityErrorCode.LAST_ADMIN,
        'Impossible de désactiver le dernier administrateur actif.',
      );
    }
  }

  private async findAccount(personId: string) {
    const account = await this.call(() => this.directory.findByPersonId(personId));
    if (!account) {
      throw ApiException.fromCatalogue(ErrorCode.RESOURCE_NOT_FOUND, { personId });
    }
    return account;
  }

  private async lookupDepartment(personId: string, accessToken?: string) {
    try {
      return await this.departments.lookup(personId, accessToken);
    } catch (error) {
      if (error instanceof DepartmentUnavailableError) {
        this.logger.error(error.message);
        throw ApiException.fromCatalogue(ErrorCode.SERVICE_UNAVAILABLE, {
          dependency: 'core-data',
        });
      }
      throw error;
    }
  }

  private async record(
    target: string,
    context: ActionContext,
    from: PlatformRole[],
    to: PlatformRole[],
  ): Promise<void> {
    try {
      await this.audit.record({
        action: 'account.roles_replaced',
        actor: context.actor.personId,
        target,
        changes: { roles: { from, to } },
        at: new Date().toISOString(),
        ...(context.requestId ? { requestId: context.requestId } : {}),
      });
    } catch (error) {
      this.logger.error(
        `Journalisation impossible (account.roles_replaced ${target}) : ${String(error)}`,
      );
    }
  }

  private async call<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof AccountNotFoundError) {
        throw ApiException.fromCatalogue(ErrorCode.RESOURCE_NOT_FOUND);
      }
      if (error instanceof DirectoryUnavailableError) {
        this.logger.error(error.message);
        throw ApiException.fromCatalogue(ErrorCode.SERVICE_UNAVAILABLE, {
          dependency: 'keycloak',
        });
      }
      throw error;
    }
  }
}

function hasRole(actor: AuthenticatedUser, role: PlatformRole): boolean {
  return actor.roles.includes(role);
}

function sameRoles(a: readonly PlatformRole[], b: readonly PlatformRole[]): boolean {
  return a.length === b.length && a.every((role, index) => role === b[index]);
}

function forbiddenScope(): ApiException {
  return ApiException.fromCatalogue(ErrorCode.AUTH_FORBIDDEN);
}
