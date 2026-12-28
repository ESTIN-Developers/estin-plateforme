/** Schémas du contrat de l'API pour les candidatures. */
import type { SubjectStatus } from '../subjects/types';

export type ApplicationStatus = 'pending' | 'accepted' | 'rejected' | 'withdrawn';

export interface Application {
  id: string;
  subjectId: string;
  subjectTitle: string;
  subjectStatus: SubjectStatus;
  supervisorId: string;
  studentId: string;
  motivation: string;
  status: ApplicationStatus;
  /** Texte de l'enseignant qui a refusé. */
  reason: string | null;
  /** Refus décidé par le système. */
  autoReason: 'student_assigned' | 'subject_full' | null;
  decidedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ApplicationSettings {
  /** Candidatures en attente permises par étudiant ; `null` : sans limite. */
  maxApplications: number | null;
}
