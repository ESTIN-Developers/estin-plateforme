import { Inject, Injectable, Logger } from '@nestjs/common';
import type { AuthenticatedUser } from '@estin/identity-core';
import { ErrorCode, moduleErrorCode } from '@estin/shell-errors';
import { ApiException } from '@estin/shell-nest';
import { ACCOUNT_MANAGER_ROLES, type Account, type AccountPage } from './account.js';
import {
  ACCOUNT_DIRECTORY,
  AccountConflictError,
  AccountNotFoundError,
  DirectoryUnavailableError,
  type AccountChanges,
  type AccountDirectory,
} from './account-directory.js';
import type {
  CreateAccountInput,
  ListAccountsQuery,
  UpdateAccountInput,
} from './account-validation.js';
import { ACCOUNT_AUDIT_SINK, type AccountAuditAction, type AccountAuditSink } from './audit.js';
import { generateTemporaryPassword } from './temporary-password.js';

/** Codes d'erreur propres aux comptes (préfixe du périmètre `identity`). */
export const AccountErrorCode = {
  SELF_DEACTIVATION: moduleErrorCode('identity', 'ACCOUNT_SELF_DEACTIVATION'),
  SELF_DEMOTION: moduleErrorCode('identity', 'ACCOUNT_SELF_DEMOTION'),
} as const;

export interface CreatedAccount {
  account: Account;
  /** Affiché une seule fois à l'administrateur ; à changer à la première connexion. */
  temporaryPassword: string;
}

/** Contexte d'une action : l'administrateur et l'identifiant de requête. */
export interface ActionContext {
  actor: AuthenticatedUser;
  requestId?: string;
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

    const changes: AccountChanges = {};
    const diff: Record<string, { from: unknown; to: unknown }> = {};
    for (const field of AUDITED_FIELDS) {
      const next = input[field];
      if (next !== undefined && next !== current[field]) {
        Object.assign(changes, { [field]: next });
        diff[field] = { from: current[field], to: next };
      }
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

    const updated = await this.call(() => this.directory.update(personId, changes));
    if (changes.enabled === false) {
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
