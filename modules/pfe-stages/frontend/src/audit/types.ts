/** Schémas du contrat de l'API pour le journal d'audit. */
export type AuditEntity =
  'subject' | 'assignment' | 'document' | 'defense' | 'defense_report' | 'internship';

export type AuditAction =
  | 'subject_approved'
  | 'subject_rejected'
  | 'subject_changes_requested'
  | 'assignment_created'
  | 'assignment_cancelled'
  | 'assignment_changed'
  | 'document_uploaded'
  | 'defense_scheduled'
  | 'defense_rescheduled'
  | 'defense_unscheduled'
  | 'defense_held'
  | 'defense_report_uploaded'
  | 'defense_archived'
  | 'internship_approved'
  | 'internship_rejected';

export interface AuditEvent {
  id: string;
  actorId: string;
  action: AuditAction;
  entityType: AuditEntity;
  /** Pour `document` et `defense_report`, la version déposée. */
  entityId: string;
  details: Record<string, string>;
  createdAt: string;
}

export interface AuditPage {
  items: AuditEvent[];
  nextCursor: string | null;
}
