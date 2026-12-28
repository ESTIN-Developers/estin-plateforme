import { Injectable, Logger } from '@nestjs/common';

export const ACCOUNT_AUDIT_ACTIONS = [
  'account.created',
  'account.updated',
  'account.deactivated',
  'account.reactivated',
  'account.roles_replaced',
] as const;

export type AccountAuditAction = (typeof ACCOUNT_AUDIT_ACTIONS)[number];

export function isAccountAuditAction(value: unknown): value is AccountAuditAction {
  return typeof value === 'string' && (ACCOUNT_AUDIT_ACTIONS as readonly string[]).includes(value);
}

/** Une action d'administration sur un compte : qui, quoi, quand (A1-02). */
export interface AccountAuditEvent {
  action: AccountAuditAction;
  /** Administrateur auteur de l'action (`person_id` de son jeton). */
  actor: string;
  /** Compte concerné. */
  target: string;
  /** Champs modifiés, avant → après. Jamais de mot de passe. */
  changes: Record<string, { from: unknown; to: unknown }>;
  /** Horodatage ISO 8601. */
  at: string;
  /** `X-Request-Id` de la requête, pour relier le journal aux autres traces. */
  requestId?: string;
}

/**
 * Destination du journal. Par défaut : une ligne JSON par action dans les journaux de
 * l'application. A1-06 ajoute une persistance interrogeable (`AuditEventStore`, table dédiée
 * du schéma `identity_audit`) sans toucher au service : brancher un magasin suffit
 * (voir `IdentityAccountsModule.forRoot({ auditStore })`).
 */
export interface AccountAuditSink {
  record(event: AccountAuditEvent): Promise<void>;
}

export const ACCOUNT_AUDIT_SINK = Symbol('ACCOUNT_AUDIT_SINK');

/** Journal simple : `[IdentityAccountsAudit] {"action":"account.created",…}`. */
@Injectable()
export class LoggerAccountAuditSink implements AccountAuditSink {
  private readonly logger = new Logger('IdentityAccountsAudit');

  async record(event: AccountAuditEvent): Promise<void> {
    this.logger.log(JSON.stringify(event));
  }
}
