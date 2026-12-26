/** Schémas du contrat de l'API pour les dossiers de PFE. */
import type { PdfVersion } from '../lib/pdf';

export type DocumentType = 'authorization' | 'thesis' | 'plagiarism_report';

export interface DocumentVersion extends PdfVersion {
  type: DocumentType;
}

export interface PfeFile {
  /** Identifiant de l'affectation. */
  id: string;
  studentId: string;
  subjectId: string;
  subjectTitle: string;
  supervisorId: string;
  academicYear: string;
  status: 'complete' | 'incomplete';
  missingDocuments: DocumentType[];
  /** Dernière version de chaque pièce déposée. */
  documents: DocumentVersion[];
  /** Soutenance programmée ; les pièces ne changent plus. */
  defenseId: string | null;
  assignedAt: string;
}
