import type { BadgeTone } from '../ui/badge';
import type { Application, ApplicationStatus } from './types';

export const APPLICATION_STATUS_LABELS: Record<ApplicationStatus, string> = {
  pending: 'En attente',
  accepted: 'Acceptée',
  rejected: 'Refusée',
  withdrawn: 'Retirée',
};

export const APPLICATION_STATUS_TONES: Record<ApplicationStatus, BadgeTone> = {
  pending: 'info',
  accepted: 'success',
  rejected: 'danger',
  withdrawn: 'neutral',
};

export const APPLICATION_STATUS_OPTIONS: { value: ApplicationStatus; label: string }[] = (
  Object.keys(APPLICATION_STATUS_LABELS) as ApplicationStatus[]
).map((value) => ({ value, label: APPLICATION_STATUS_LABELS[value] }));

export const DEFAULT_MAX_APPLICATIONS = 3;

export function countActiveApplications(applications: Application[]): number {
  return applications.filter((a) => a.status === 'pending' || a.status === 'accepted').length;
}

export function canWithdrawApplication(status: ApplicationStatus): boolean {
  return status === 'pending';
}

export function canDecideApplication(status: ApplicationStatus): boolean {
  return status === 'pending';
}
