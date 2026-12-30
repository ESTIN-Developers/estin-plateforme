import { Badge } from '../ui/badge';
import { APPLICATION_STATUS_LABELS, APPLICATION_STATUS_TONES } from './labels';
import type { ApplicationStatus } from './types';

export function ApplicationStatusBadge({ status }: { status: ApplicationStatus }) {
  return <Badge tone={APPLICATION_STATUS_TONES[status]}>{APPLICATION_STATUS_LABELS[status]}</Badge>;
}
