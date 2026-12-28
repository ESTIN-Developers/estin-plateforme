import { Badge } from '../ui/badge';
import { STATUS_LABELS } from './labels';
import type { DefenseStatus } from './types';

export function DefenseStatusBadge({ status }: { status: DefenseStatus }) {
  const { label, tone } = STATUS_LABELS[status];
  return <Badge tone={tone}>{label}</Badge>;
}
