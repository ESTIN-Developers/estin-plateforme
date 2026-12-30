export type DocumentType = 'authorization' | 'thesis' | 'plagiarism_report';

export interface DocumentVersion {
  id: string;
  documentId: string;
  type: DocumentType;
  version: number;
  fileName: string;
  sizeBytes: number;
  sha256: string;
  uploadedBy: string;
  createdAt: string;
}

export interface DossierDocumentSlot {
  type: DocumentType;
  present: boolean;
  latestVersion: DocumentVersion | null;
}

export interface Dossier {
  assignmentId: string;
  studentId: string;
  subjectId: string;
  supervisorId: string;
  complete: boolean;
  documents: DossierDocumentSlot[];
  defenseId: string | null;
}

export interface DossierListResponse {
  data: Dossier[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export interface DossierHistoryResponse {
  data: DocumentVersion[];
}
