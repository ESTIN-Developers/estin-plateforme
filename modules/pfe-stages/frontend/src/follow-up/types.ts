/** Schémas du contrat de l'API pour le suivi par la scolarité. */
import type { ApplicationStatus } from '../applications/types';
import type { DefenseStatus } from '../defenses/types';
import type { DocumentType } from '../files/types';
import type { Domain, Specialty, SubjectStatus } from '../subjects/types';

export interface Indicators {
  academicYear: string;
  specialty: Specialty | null;
  generatedAt: string;
  subjects: {
    byStatus: Record<SubjectStatus, number>;
    capacity: number;
    placesTaken: number;
    withoutApplication: number;
    withoutAssignment: number;
  };
  applications: { byStatus: Record<ApplicationStatus, number> };
  students: { applicants: number; assigned: number; unassigned: number };
  files: { complete: number; incomplete: number; missing: Record<DocumentType, number> };
  defenses: { byStatus: Record<DefenseStatus, number>; toSchedule: number; upcoming: number };
}

export interface WatchedSubject {
  subjectId: string;
  title: string;
  supervisorId: string;
  domain: Domain | null;
  specialties: Specialty[];
  status: SubjectStatus;
  capacity: number;
  applications: number;
  pendingApplications: number;
  assigned: number;
}

export interface SummaryRow {
  /** Aussi l'identifiant du dossier. */
  assignmentId: string;
  studentId: string;
  specialty: Specialty | null;
  subjectId: string;
  subjectTitle: string;
  domain: Domain | null;
  supervisorId: string;
  assignedAt: string;
  fileStatus: 'complete' | 'incomplete';
  missingDocuments: DocumentType[];
  defense: {
    id: string;
    status: DefenseStatus;
    startsAt: string;
    endsAt: string;
    roomId: string;
    presidentId: string | null;
  } | null;
}

export interface ReminderRun {
  files: number;
  sent: number;
  skipped: number;
}
