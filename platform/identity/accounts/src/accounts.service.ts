import { Inject, Injectable, Logger } from '@nestjs/common';
import { canonicalRoles, type PlatformRole } from '@estin/identity-core';
import { ErrorCode } from '@estin/shell-errors';
import { ApiException } from '@estin/shell-nest';
import {
  ACCOUNT_MANAGER_ROLES,
  ASSIGNABLE_ROLES,
  type Account,
  type AccountPage,
} from './account.js';
import type { ActionContext } from './action-context.js';
import {
  ACCOUNT_DIRECTORY,
  AccountConflictError,
  AccountNotFoundError,
  DirectoryUnavailableError,
  type AccountChanges,
  type AccountDirectory,
} from './account-directory.js';
import { AccountMutationLock } from './account-mutation-lock.js';
import type {
  CreateAccountInput,
  ListAccountsQuery,
  UpdateAccountInput,
} from './account-validation.js';
import { ACCOUNT_AUDIT_SINK, type AccountAuditAction, type AccountAuditSink } from './audit.js';
import { AccountErrorCode } from './error-codes.js';
import { ROLE_MUTATION_LOCK_KEY, RoleAssignmentsService } from './role-assignments.service.js';
import { generateTemporaryPassword } from './temporary-password.js';

export { AccountErrorCode } from './error-codes.js';
export type { ActionContext } from './action-context.js';

export interface CreatedAccount {
  account: Account;
  /** Affiché une seule fois à l'administrateur ; à changer à la première connexion. */
  temporaryPassword: string;
}

const AUDITED_FIELDS = ['firstName', 'lastName', 'email', 'role', 'enabled'] as const;

/**
 * Règles de gestion des comptes (A1-02). Le contrôle « administrateur seulement » est fait par le
 * guard (`@Roles`) ; ce service applique les règles métier et journalise chaque modification.
 */
@Injectable()
export class AccountsService {
  private readonly logger = new Logger('IdentityAccounts');

  constructor(
    @Inject(ACCOUNT_DIRECTORY) private readonly directory: AccountDirectory,
    @Inject(ACCOUNT_AUDIT_SINK) private readonly audit: AccountAuditSink,
    @Inject(RoleAssignmentsService) private readonly roles: RoleAssignmentsService,
    @Inject(AccountMutationLock) private readonly lock: AccountMutationLock,
  ) {}

  async list(query: ListAccountsQuery): Promise<AccountPage> {
    const { items, total } = await this.call(() =>
      this.directory.list({
        search: query.q,
        offset: (query.page - 1) * query.pageSize,
        limit: query.pageSize,
      }),
    );
    return { items, page: query.page, pageSize: query.pageSize, total };
  }

  async get(personId: string): Promise<Account> {
    const account = await this.call(() => this.directory.findByPersonId(personId));
    if (!account) {
      throw ApiException.fromCatalogue(ErrorCode.RESOURCE_NOT_FOUND, { personId });
    }
    return account;
  }

  async create(input: CreateAccountInput, context: ActionContext): Promise<CreatedAccount> {
    if (await this.call(() => this.directory.findByPersonId(input.personId))) {
      throw conflict('personId', 'Un compte existe déjà pour cet identifiant.');
    }
    if (await this.call(() => this.directory.findByEmail(input.email))) {
      throw conflict('email', 'Cette adresse est déjà utilisée par un autre compte.');
    }
    const temporaryPassword = generateTemporaryPassword();
    const account = await this.call(() => this.directory.create({ ...input, temporaryPassword }));
    await this.record('account.created', account.personId, context, {
      firstName: { from: null, to: account.firstName },
      lastName: { from: null, to: account.lastName },
      email: { from: null, to: account.email },
      role: { from: null, to: account.role },
      ...(account.departmentId ? { departmentId: { from: null, to: account.departmentId } } : {}),
    });
    return { account, temporaryPassword };
  }

  async update(
    personId: string,
    input: UpdateAccountInput,
    context: ActionContext,
  ): Promise<Account> {
    if (input.role !== undefined || input.enabled === false) {
      return this.lock.runExclusive(ROLE_MUTATION_LOCK_KEY, () =>
        this.updateLocked(personId, input, context),
      );
    }
    return this.updateLocked(personId, input, context);
  }

  private async updateLocked(
    personId: string,
    input: UpdateAccountInput,
    context: ActionContext,
  ): Promise<Account> {
    const current = await this.get(personId);
    const self = personId === context.actor.personId;
    if (self && input.enabled === false) {
      throw new ApiException(
        409,
        AccountErrorCode.SELF_DEACTIVATION,
        'Vous ne pouvez pas désactiver votre propre compte.',
      );
    }
    if (
      self &&
      input.role !== undefined &&
      !(ACCOUNT_MANAGER_ROLES as readonly string[]).includes(input.role)
    ) {
      throw new ApiException(
        409,
        AccountErrorCode.SELF_DEMOTION,
        "Vous ne pouvez pas retirer votre propre rôle d'administration.",
      );
    }
    if (input.enabled === false) {
      await this.roles.assertCanDeactivateLocked(personId, current.roles);
    }

    let desiredRoles: PlatformRole[] | undefined;
    if (input.role !== undefined) {
      desiredRoles = canonicalRoles([
        ...current.roles.filter((role) => !(ASSIGNABLE_ROLES as readonly string[]).includes(role)),
        input.role,
        // Un chef de département reste enseignant : on conserve l'invariant lors de la
        // modification historique du rôle principal.
        ...(current.roles.includes('department-head') && input.role !== 'teacher'
          ? (['teacher'] as const)
          : []),
      ]);
    }
    const roleChanged = desiredRoles !== undefined && !sameRoleSet(current.roles, desiredRoles);

    const changes: AccountChanges = {};
    const diff: Record<string, { from: unknown; to: unknown }> = {};
    for (const field of AUDITED_FIELDS) {
      if (field === 'role') continue;
      const next = input[field];
      if (next !== undefined && next !== current[field]) {
        Object.assign(changes, { [field]: next });
        diff[field] = { from: current[field], to: next };
      }
    }
    if (roleChanged) {
      diff['role'] = { from: current.role, to: input.role };
    }
    if (Object.keys(diff).length === 0) {
      return current;
    }
    if (changes.email !== undefined) {
      const owner = await this.call(() => this.directory.findByEmail(changes.email as string));
      if (owner && owner.personId !== personId) {
        throw conflict('email', 'Cette adresse est déjà utilisée par un autre compte.');
      }
    }

    if (roleChanged && desiredRoles) {
      await this.roles.replaceRolesLocked(personId, desiredRoles, context, { audit: false });
    }
    const updated =
      Object.keys(changes).length > 0
        ? await this.call(() => this.directory.update(personId, changes))
        : await this.get(personId);
    if (changes.enabled === false && !roleChanged) {
      // Sessions coupées tout de suite ; le jeton d'accès déjà émis expire en 5 min au plus.
      await this.call(() => this.directory.endSessions(personId));
    }
    const action: AccountAuditAction =
      changes.enabled === false
        ? 'account.deactivated'
        : changes.enabled === true
          ? 'account.reactivated'
          : 'account.updated';
    await this.record(action, personId, context, diff);
    return updated;
  }

  private async record(
    action: AccountAuditAction,
    target: string,
    context: ActionContext,
    changes: Record<string, { from: unknown; to: unknown }>,
  ): Promise<void> {
    try {
      await this.audit.record({
        action,
        actor: context.actor.personId,
        target,
        changes,
        at: new Date().toISOString(),
        ...(context.requestId ? { requestId: context.requestId } : {}),
      });
    } catch (error) {
      // L'action a eu lieu : on ne la fait pas échouer, mais l'absence de trace est signalée.
      this.logger.error(`Journalisation impossible (${action} ${target}) : ${String(error)}`);
    }
  }

  /** Traduit les erreurs de l'annuaire en erreurs au format commun. */
  private async call<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof AccountConflictError) {
        throw conflict(
          error.field,
          error.field === 'email'
            ? 'Cette adresse est déjà utilisée par un autre compte.'
            : 'Un compte existe déjà pour cet identifiant.',
        );
      }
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

function conflict(field: 'personId' | 'email', message: string): ApiException {
  return ApiException.fromCatalogue(ErrorCode.RESOURCE_CONFLICT, { field }, message);
}

function sameRoleSet(a: readonly PlatformRole[], b: readonly PlatformRole[]): boolean {
  const left = canonicalRoles(a);
  const right = canonicalRoles(b);
  return left.length === right.length && left.every((role, index) => role === right[index]);
}
