/** Schémas du contrat de l'API pour les sujets. */
export type SubjectStatus =
  'draft' | 'submitted' | 'in_review' | 'approved' | 'rejected' | 'changes_requested' | 'closed';

export type Domain = 'ai' | 'cybersecurity' | 'networks' | 'software' | 'embedded' | 'other';

export type Specialty = 'ai_data_science' | 'cybersecurity' | 'smart_connected_systems';

export interface SubjectContent {
  title: string;
  description: string;
  problem: string;
  objectives: string;
  technologies: string[];
  prerequisites: string;
  constraints: string;
  domain: Domain | null;
  capacity: number;
  specialties: Specialty[];
}

export interface Subject extends SubjectContent {
  id: string;
  academicYear: string;
  status: SubjectStatus;
  /** Motif du dernier refus ou renvoi. */
  reason: string | null;
  supervisorId: string;
  sourceId: string | null;
  submittedAt: string | null;
  decidedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SubjectEvent {
  id: string;
  fromStatus: SubjectStatus | null;
  toStatus: SubjectStatus;
  actorId: string;
  reason: string | null;
  createdAt: string;
}

export interface SubjectQuota {
  academicYear: string;
  used: number;
  limit: number;
}
