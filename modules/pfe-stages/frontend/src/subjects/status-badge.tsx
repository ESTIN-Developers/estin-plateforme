import { Badge } from '../ui/badge';
import { STATUS_LABELS } from './labels';
import type { SubjectStatus } from './types';

export function SubjectStatusBadge({ status }: { status: SubjectStatus }) {
  const { label, tone } = STATUS_LABELS[status];
  return <Badge tone={tone}>{label}</Badge>;
}
