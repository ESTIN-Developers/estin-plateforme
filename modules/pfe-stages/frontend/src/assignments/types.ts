/** Schéma `Assignment` du contrat de l'API. */
export interface Assignment {
  id: string;
  studentId: string;
  subjectId: string;
  subjectTitle: string;
  supervisorId: string;
  academicYear: string;
  /** Candidature acceptée ; `null` après un changement fait par la scolarité. */
  applicationId: string | null;
  status: 'active' | 'cancelled';
  assignedBy: string;
  /** Motif du changement qui l'a créée, ou de son annulation. */
  reason: string | null;
  cancelledBy: string | null;
  cancelledAt: string | null;
  createdAt: string;
}
