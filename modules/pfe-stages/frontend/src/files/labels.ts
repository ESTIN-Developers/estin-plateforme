import type { DocumentType, PfeFile } from './types';

/** Ordre d'affichage des pièces. */
export const DOCUMENT_TYPES: readonly DocumentType[] = [
  'authorization',
  'thesis',
  'plagiarism_report',
];

export const DOCUMENTS: Record<
  DocumentType,
  { title: string; upload: string; missing: string; from: 'student' | 'supervisor' }
> = {
  authorization: {
    title: 'Autorisation de soutenance',
    upload: 'Déposer l’autorisation',
    missing: 'autorisation de soutenance manquante',
    from: 'supervisor',
  },
  thesis: {
    title: 'Mémoire final',
    upload: 'Déposer le mémoire',
    missing: 'mémoire manquant',
    from: 'student',
  },
  plagiarism_report: {
    title: 'Rapport de plagiat',
    upload: 'Déposer le rapport de plagiat',
    missing: 'rapport de plagiat manquant',
    from: 'student',
  },
};

export type FileState = Pick<PfeFile, 'status' | 'missingDocuments'>;

export const fileStatusText = ({ status, missingDocuments }: FileState) =>
  status === 'complete'
    ? 'Complet'
    : `Incomplet : ${missingDocuments.map((type) => DOCUMENTS[type].missing).join(', ')}`;
