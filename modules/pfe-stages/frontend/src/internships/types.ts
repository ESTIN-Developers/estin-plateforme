/** Schémas du contrat de l'API pour les déclarations de stage. */
import type { Specialty } from '../subjects/types';

export type InternshipStatus = 'submitted' | 'approved' | 'rejected' | 'withdrawn';

export interface InternshipContent {
  organizationName: string;
  organizationAddress: string;
  organizationCountry: string;
  representativeName: string;
  organizationPhone: string;
  organizationEmail: string;
  coSupervisorName: string;
  coSupervisorPosition: string;
  coSupervisorEmail: string;
  coSupervisorPhone: string;
  topic: string;
  workProgram: string;
  /** `AAAA-MM-JJ`. */
  startsOn: string;
  /** Dernier jour, inclus. */
  endsOn: string;
  confidentialReport: boolean;
}

export interface Internship extends InternshipContent {
  id: string;
  studentId: string;
  assignmentId: string;
  subjectId: string;
  subjectTitle: string;
  supervisorId: string;
  academicYear: string;
  status: InternshipStatus;
  partnershipConfirmed: boolean | null;
  specialty: Specialty | null;
  /** Motif d'un refus. */
  reason: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  createdAt: string;
  updatedAt: string;
}
