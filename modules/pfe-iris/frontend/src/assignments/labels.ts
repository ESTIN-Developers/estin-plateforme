import type { BadgeTone } from '../ui/badge';
import type { AssignmentStatus } from './types';

export const ASSIGNMENT_STATUS_LABELS: Record<AssignmentStatus, string> = {
  active: 'Active',
  cancelled: 'Annulée',
};

export const ASSIGNMENT_STATUS_TONES: Record<AssignmentStatus, BadgeTone> = {
  active: 'success',
  cancelled: 'neutral',
};

export const ASSIGNMENT_STATUS_OPTIONS: { value: AssignmentStatus; label: string }[] = (
  Object.keys(ASSIGNMENT_STATUS_LABELS) as AssignmentStatus[]
).map((value) => ({ value, label: ASSIGNMENT_STATUS_LABELS[value] }));

export function canCancelAssignment(status: AssignmentStatus): boolean {
  return status === 'active';
}
