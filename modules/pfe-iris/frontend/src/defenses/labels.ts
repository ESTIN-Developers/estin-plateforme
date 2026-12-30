import type { BadgeTone } from '../ui/badge';
import type { Defense, DefenseStatus } from './types';

export const DEFENSE_STATUS_LABELS: Record<DefenseStatus, string> = {
  scheduled: 'Programmée',
  held: 'Tenue',
  report_submitted: 'Rapport déposé',
  cancelled: 'Annulée',
};

export const DEFENSE_STATUS_TONES: Record<DefenseStatus, BadgeTone> = {
  scheduled: 'info',
  held: 'warning',
  report_submitted: 'success',
  cancelled: 'neutral',
};

export const DEFENSE_STATUS_OPTIONS: { value: DefenseStatus; label: string }[] = (
  Object.keys(DEFENSE_STATUS_LABELS) as DefenseStatus[]
).map((value) => ({ value, label: DEFENSE_STATUS_LABELS[value] }));

export function reportDownloadUrl(versionId: string): string {
  return `/api/v1/pfe-iris/defense-reports/${encodeURIComponent(versionId)}/content`;
}

export function isJuryPresident(defense: Defense, personId: string): boolean {
  return defense.jury.some((m) => m.teacherId === personId && m.isPresident);
}

export function canUploadReport(defense: Defense): boolean {
  return defense.status === 'scheduled' || defense.status === 'held';
}

export function canArchiveDefense(defense: Defense): boolean {
  return defense.status === 'report_submitted' && defense.archivedAt === null;
}

export function toIsoOrEmpty(localValue: string): string {
  if (!localValue) return '';
  const date = new Date(localValue);
  if (Number.isNaN(date.getTime())) return localValue;
  return date.toISOString();
}
