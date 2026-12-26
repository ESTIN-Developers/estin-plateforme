import type { ProjectSummary } from '../../api';
import { DOCUMENT_TYPE_LABELS, personName } from '../../format';
import { missingDocuments } from '../../project-labels';

/** « Mémoire final, Rapport de plagiat » : pièces obligatoires qui manquent au dossier. */
export const missingLabel = (project: ProjectSummary) =>
  missingDocuments(project)
    .map((type) => DOCUMENT_TYPE_LABELS[type])
    .join(', ');

/**
 * Message d'un rappel envoyé (`sendProjectReminder`) : l'API donne les identifiants des personnes
 * prévenues ; ceux de l'étudiant et de l'encadrant du dossier sont nommés.
 */
export function reminderMessage(recipients: string[], project: ProjectSummary): string {
  const described = recipients.map((id) => {
    if (id === project.student.id) return `${personName(project.student) ?? id} (étudiant)`;
    if (id === project.supervisor?.id) return `${personName(project.supervisor) ?? id} (encadrant)`;
    return id;
  });
  return described.length > 0 ? `Rappel envoyé à ${described.join(', ')}.` : 'Rappel envoyé.';
}
