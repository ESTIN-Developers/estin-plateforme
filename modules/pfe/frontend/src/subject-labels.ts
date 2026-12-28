import type { Campaign, SubjectStatus, SubjectSummary } from './api';
import { EMPTY, formatNumber, plural } from './format';

/** Sujets ouverts aux candidatures, ou qui l'ont été : places et candidatures ont un sens. */
const PUBLISHED: SubjectStatus[] = ['validated', 'closed'];

export const isPublished = (subject: SubjectSummary) => PUBLISHED.includes(subject.status);

/** Étudiants affectés au sujet (capacité moins places restantes). */
export function assignedCount(subject: SubjectSummary): number {
  const capacity = subject.capacity ?? 0;
  return Math.max(0, capacity - (subject.placesLeft ?? capacity));
}

/** « 1 affecté sur 2 » pour un sujet publié, sinon « — ». */
export function assignedLabel(subject: SubjectSummary): string {
  if (!isPublished(subject) || !subject.capacity) return EMPTY;
  return `${plural(assignedCount(subject), 'affecté', 'affectés')} sur ${formatNumber(subject.capacity)}`;
}

/**
 * Propositions closes : campagne close, ou passée à une autre phase que les propositions. Seule
 * la campagne le dit ; sans elle (indisponible), rien n'est fermé d'avance (l'API vérifie).
 */
export const proposalsClosed = (campaign: Campaign): boolean =>
  campaign.status === 'closed' ||
  (campaign.currentPhase !== undefined && campaign.currentPhase !== 'proposals');

/** Sujets comptés dans le quota de la campagne (les sujets refusés n'en font pas partie). */
export const countedSubjects = (subjects: SubjectSummary[]) =>
  subjects.filter((subject) => subject.status !== 'rejected').length;
