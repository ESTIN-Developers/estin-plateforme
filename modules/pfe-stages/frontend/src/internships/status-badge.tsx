import { Badge } from '../ui/badge';
import { STATUS_LABELS } from './labels';
import type { InternshipStatus } from './types';

export function InternshipStatusBadge({ status }: { status: InternshipStatus }) {
  const { label, tone } = STATUS_LABELS[status];
  return <Badge tone={tone}>{label}</Badge>;
}
