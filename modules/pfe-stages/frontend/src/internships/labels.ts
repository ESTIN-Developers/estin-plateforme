import type { Tone } from '../ui/badge';
import type { InternshipStatus } from './types';

export const STATUS_LABELS: Record<InternshipStatus, { label: string; tone: Tone }> = {
  submitted: { label: 'En attente', tone: 'warning' },
  approved: { label: 'Validée', tone: 'success' },
  rejected: { label: 'Refusée', tone: 'danger' },
  withdrawn: { label: 'Retirée', tone: 'neutral' },
};
