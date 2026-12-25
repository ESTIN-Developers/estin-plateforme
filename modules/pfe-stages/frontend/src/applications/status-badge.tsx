import { Badge } from '../ui/badge';
import { APPLICATION_STATUS_LABELS } from './labels';
import type { ApplicationStatus } from './types';

export function ApplicationStatusBadge({ status }: { status: ApplicationStatus }) {
  const { label, tone } = APPLICATION_STATUS_LABELS[status];
  return <Badge tone={tone}>{label}</Badge>;
}
