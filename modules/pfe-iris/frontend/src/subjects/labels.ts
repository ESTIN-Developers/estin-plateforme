import type { BadgeTone } from '../ui/badge';
import type { Subject, SubjectStatus } from './types';

export const SUBJECT_STATUS_LABELS: Record<SubjectStatus, string> = {
  draft: 'Brouillon',
  submitted: 'Soumis',
  in_review: "En cours d'examen",
  validated: 'Validé',
  to_revise: 'À modifier',
  rejected: 'Refusé',
  closed: 'Clôturé',
};

export const SUBJECT_STATUS_TONES: Record<SubjectStatus, BadgeTone> = {
  draft: 'neutral',
  submitted: 'info',
  in_review: 'info',
  validated: 'success',
  to_revise: 'warning',
  rejected: 'danger',
  closed: 'neutral',
};

export const SUBJECT_STATUS_OPTIONS: { value: SubjectStatus; label: string }[] = (
  Object.keys(SUBJECT_STATUS_LABELS) as SubjectStatus[]
).map((value) => ({ value, label: SUBJECT_STATUS_LABELS[value] }));

export const DEFAULT_MAX_SUBJECTS = 3;
export const RECOMMENDED_MIN_SUBJECTS = 2;

const QUOTA_STATUSES: readonly SubjectStatus[] = [
  'submitted',
  'in_review',
  'to_revise',
  'validated',
];

export function canTeacherEdit(status: SubjectStatus): boolean {
  return status === 'draft' || status === 'to_revise';
}

export function canAdminReview(status: SubjectStatus): boolean {
  return status === 'submitted';
}

export function canAdminDecide(status: SubjectStatus): boolean {
  return status === 'submitted' || status === 'in_review';
}

export function canAdminClose(status: SubjectStatus): boolean {
  return status === 'validated';
}

export function countQuotaSubjects(subjects: Subject[]): number {
  return subjects.filter((s) => QUOTA_STATUSES.includes(s.status)).length;
}

export function formatCapacity(capacity: number | null): string {
  if (capacity === null) return 'Non renseignée';
  return `${capacity} étudiant${capacity > 1 ? 's' : ''}`;
}

export function formatAvailability(capacity: number | null, activeAssignmentsCount = 0): string {
  if (capacity === null) return 'Capacité non renseignée';
  const remaining = Math.max(0, capacity - activeAssignmentsCount);
  if (remaining === 0) return `Complet (${activeAssignmentsCount} / ${capacity})`;
  return `${remaining} place${remaining > 1 ? 's' : ''} restante${remaining > 1 ? 's' : ''} sur ${capacity}`;
}

export function statusLabel(status: string | null): string {
  if (!status) return 'Création';
  return SUBJECT_STATUS_LABELS[status as SubjectStatus] ?? status;
}
