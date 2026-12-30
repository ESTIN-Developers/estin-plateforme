import type { DocumentType, Dossier } from './types';

export const DOCUMENT_TYPES: readonly DocumentType[] = [
  'authorization',
  'thesis',
  'plagiarism_report',
];

export const DOCUMENT_TYPE_LABELS: Record<DocumentType, string> = {
  authorization: 'Autorisation de soutenance',
  thesis: 'Mémoire final',
  plagiarism_report: 'Rapport de plagiat',
};

export const DOCUMENT_TYPE_OWNER_LABELS: Record<DocumentType, string> = {
  authorization: 'Encadrant',
  thesis: 'Étudiant',
  plagiarism_report: 'Étudiant',
};

export function missingDocumentTypes(dossier: Dossier): DocumentType[] {
  return dossier.documents.filter((slot) => !slot.present).map((slot) => slot.type);
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${Math.round((bytes / 1024) * 10) / 10} Ko`;
  return `${Math.round((bytes / (1024 * 1024)) * 10) / 10} Mo`;
}

export function documentDownloadUrl(versionId: string): string {
  return `/api/v1/pfe-iris/document-versions/${encodeURIComponent(versionId)}/content`;
}

export function canUserUploadType(
  dossier: Dossier,
  userPersonId: string,
  type: DocumentType,
): boolean {
  if (dossier.defenseId !== null) return false;
  if (type === 'authorization') return dossier.supervisorId === userPersonId;
  return dossier.studentId === userPersonId;
}
