import type { Tx } from '../database/prisma.service.js';

/** Actions journalisées. */
export const AUDIT_ACTIONS = [
  'subject_approved',
  'subject_rejected',
  'subject_changes_requested',
  'assignment_created',
  'assignment_cancelled',
  'assignment_changed',
  'document_uploaded',
  'defense_scheduled',
  'defense_rescheduled',
  'defense_unscheduled',
  'defense_held',
  'defense_report_uploaded',
  'defense_archived',
  'internship_approved',
  'internship_rejected',
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

/** Pour `document` et `defense_report`, l'identifiant est celui de la version déposée. */
export const AUDIT_ENTITIES = [
  'subject',
  'assignment',
  'document',
  'defense',
  'defense_report',
  'internship',
] as const;
export type AuditEntity = (typeof AUDIT_ENTITIES)[number];

export interface NewAuditEvent {
  actorId: string;
  action: AuditAction;
  entityType: AuditEntity;
  entityId: string;
  /** Codes, identifiants et titres ; jamais de phrases. */
  details: Record<string, string>;
}

/** À appeler dans la transaction de l'action : l'entrée existe si et seulement si l'action a eu lieu. */
export async function recordAudit(tx: Tx, event: NewAuditEvent): Promise<void> {
  await tx.auditEvent.create({ data: event });
}
