import { isTeacher, type Session } from '../lib/session';
import type { Subject, SubjectStatus } from './types';

export const isAuthor = (session: Session, subject: Subject) =>
  isTeacher(session) && subject.supervisorId === session.personId;

/** Le contenu n'est modifiable qu'avant la soumission ou après un renvoi. */
export const isEditable = (status: SubjectStatus) =>
  status === 'draft' || status === 'changes_requested';

/** En attente de la décision de la scolarité. */
export const isPending = (status: SubjectStatus) =>
  status === 'submitted' || status === 'in_review';

/** Ce que la soumission exige en plus d'un brouillon (l'API le revérifie). */
export function missingForSubmission(subject: Subject): string[] {
  const missing: [boolean, string][] = [
    [subject.problem === '', 'problématique'],
    [subject.objectives === '', 'objectifs'],
    [subject.domain === null, 'domaine'],
    [subject.technologies.length === 0, 'technologies'],
    [subject.specialties.length === 0, 'spécialités'],
  ];
  return missing.filter(([isMissing]) => isMissing).map(([, label]) => label);
}
