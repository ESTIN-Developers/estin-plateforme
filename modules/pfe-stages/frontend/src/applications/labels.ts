import type { Tone } from '../ui/badge';
import type { Application, ApplicationStatus } from './types';

export const APPLICATION_STATUS_LABELS: Record<ApplicationStatus, { label: string; tone: Tone }> = {
  pending: { label: 'En attente', tone: 'info' },
  accepted: { label: 'Acceptée', tone: 'success' },
  rejected: { label: 'Refusée', tone: 'danger' },
  withdrawn: { label: 'Retirée', tone: 'neutral' },
};

/** Les refus du système, dits à l'étudiant ou à ceux qui suivent ses candidatures. */
const AUTOMATIC_REASONS = {
  student: {
    student_assigned: 'Vous avez été affecté à un autre sujet.',
    subject_full: 'Le sujet a atteint sa capacité.',
  },
  staff: {
    student_assigned: 'Étudiant affecté à un autre sujet.',
    subject_full: 'Sujet complet.',
  },
};

export const rejectionReason = (
  { reason, autoReason }: Application,
  reader: keyof typeof AUTOMATIC_REASONS,
) => (autoReason ? AUTOMATIC_REASONS[reader][autoReason] : reason);
