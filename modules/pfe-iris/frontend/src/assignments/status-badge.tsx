import { Badge } from '../ui/badge';
import { ASSIGNMENT_STATUS_LABELS, ASSIGNMENT_STATUS_TONES } from './labels';
import type { AssignmentStatus } from './types';

export function AssignmentStatusBadge({ status }: { status: AssignmentStatus }) {
  return <Badge tone={ASSIGNMENT_STATUS_TONES[status]}>{ASSIGNMENT_STATUS_LABELS[status]}</Badge>;
}
