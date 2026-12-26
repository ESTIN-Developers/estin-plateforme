import { Injectable, Logger } from '@nestjs/common';

export type AccountAuditAction =
  | 'account.created'
  | 'account.updated'
  | 'account.deactivated'
  | 'account.reactivated'
  | 'account.roles_replaced';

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
 * Destination du journal. Implémentation actuelle : une ligne JSON par action dans les journaux
 * de l'application. Le journal d'audit complet (A1-06) fournira une autre implémentation
 * (table dédiée) sans toucher au service.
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
