import type { DocumentType, Project, ProjectSummary } from './api';

/** Pièces obligatoires du dossier, dans l'ordre du dépôt. */
export const REQUIRED_DOCUMENTS: DocumentType[] = ['authorization', 'thesis', 'plagiarism-report'];

/** Pièces obligatoires manquantes : celles de l'API, sinon déduites des pièces du dossier. */
export function missingDocuments(project: ProjectSummary | Project): DocumentType[] {
  if (project.missingDocuments) return project.missingDocuments;
  if (project.complete) return [];
  const documents = 'documents' in project ? (project.documents ?? []) : [];
  return REQUIRED_DOCUMENTS.filter((type) => !documents.some((item) => item.type === type));
}

/** Le dossier a une version de cette pièce. */
export const hasDocument = (project: Project, type: DocumentType) =>
  (project.documents ?? []).some((item) => item.type === type);
