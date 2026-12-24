import type { AccountAuditAction, AccountAuditEvent } from './audit.js';

/**
 * Entrée du journal d'audit persistée (A1-06), telle que renvoyée par
 * `GET /api/v1/identity/audit-events` : qui a fait quoi, sur quel compte, quand.
 * `changes` ne contient que des diffs avant → après en liste blanche — jamais de secret.
 */
export interface StoredAuditEvent {
  id: string;
  action: AccountAuditAction;
  /** Administrateur auteur de l'action (`person_id` de son jeton). */
  actor: string;
  /** Compte concerné. */
  target: string;
  /** Champs modifiés, avant → après. Jamais de mot de passe. */
  changes: Record<string, { from: unknown; to: unknown }>;
  /** Horodatage ISO 8601 de l'action. */
  occurredAt: string;
  /** `X-Request-Id` de la requête, si elle en avait un. */
  requestId?: string;
}

/** Filtres de `GET /api/v1/identity/audit-events` (pagination héritée des comptes). */
export interface ListAuditEventsQuery {
  actor?: string;
  target?: string;
  action?: AccountAuditAction;
  /** Borne basse incluse sur `occurredAt` (ISO 8601). */
  from?: string;
  /** Borne haute incluse sur `occurredAt` (ISO 8601). */
  to?: string;
  page: number;
  pageSize: number;
}

export interface AuditEventPage {
  items: StoredAuditEvent[];
  page: number;
  pageSize: number;
  total: number;
}

/**
 * Magasin du journal d'audit (A1-06) : écrit via `record` (même contrat que
 * `AccountAuditSink`) et relit via `list`. Ajouté au module par
 * `IdentityAccountsModule.forRoot({ auditStore })` ou `{ auditDatabaseUrl }` ;
 * absent → seule la journalisation applicative par défaut existe et l'API de
 * consultation répond 503 (voir `AuditEventsService`).
 */
export interface AuditEventStore {
  record(event: AccountAuditEvent): Promise<void>;
  list(query: ListAuditEventsQuery): Promise<AuditEventPage>;
}

export const AUDIT_EVENT_STORE = Symbol('AUDIT_EVENT_STORE');

/** URL de connexion au PostgreSQL du journal (variable `IDENTITY_AUDIT_DATABASE_URL`). */
export const IDENTITY_AUDIT_DATABASE_URL = Symbol('IDENTITY_AUDIT_DATABASE_URL');
