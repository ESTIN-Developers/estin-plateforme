import type { Assignment } from '../assignments/types';
import { countOf } from '../lib/format';
import type { Subject } from '../subjects/types';
import type { Application } from './types';

export const pendingCount = (applications: Application[]) =>
  applications.filter((application) => application.status === 'pending').length;

/**
 * Pourquoi l'étudiant ne peut pas candidater à un sujet qu'il n'a jamais demandé ; l'API revérifie
 * tout.
 */
export function applicationObstacle(
  subject: Pick<Subject, 'status'>,
  {
    applications,
    assignment,
    maxApplications,
  }: {
    applications: Application[];
    assignment: Assignment | undefined;
    maxApplications: number | null;
  },
): string | undefined {
  if (assignment) return 'Vous êtes déjà affecté à un sujet : vous ne pouvez plus candidater.';
  if (subject.status === 'closed') {
    return 'Ce sujet est complet : il n’accepte plus de candidatures.';
  }
  if (maxApplications !== null && pendingCount(applications) >= maxApplications) {
    return `Vous avez atteint la limite de ${countOf(maxApplications, 'candidature')} en attente. Retirez-en une pour candidater à ce sujet.`;
  }
  return undefined;
}
