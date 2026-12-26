/** Types d'avis du contrat (`NotificationInbox`). */
export type NotificationType =
  | 'subject_approved'
  | 'subject_rejected'
  | 'subject_changes_requested'
  | 'application_received'
  | 'application_accepted'
  | 'application_rejected'
  | 'assignment_cancelled'
  | 'assignment_changed'
  | 'document_uploaded'
  | 'documents_expected'
  | 'defense_scheduled'
  | 'defense_rescheduled'
  | 'defense_unscheduled'
  | 'defense_report_uploaded'
  | 'internship_approved'
  | 'internship_rejected';

export interface Notification {
  id: string;
  type: NotificationType;
  params: Record<string, string>;
  /** Page à ouvrir, relative au module. */
  link: string;
  read: boolean;
  createdAt: string;
}

export interface Inbox {
  items: Notification[];
  unreadCount: number;
}
