import { Badge } from '../ui/badge';
import { SUBJECT_STATUS_LABELS, SUBJECT_STATUS_TONES } from './labels';
import type { SubjectStatus } from './types';

export function SubjectStatusBadge({ status }: { status: SubjectStatus }) {
  return <Badge tone={SUBJECT_STATUS_TONES[status]}>{SUBJECT_STATUS_LABELS[status]}</Badge>;
}
