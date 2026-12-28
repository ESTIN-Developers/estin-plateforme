/** Schémas du contrat de l'API pour les soutenances. */
import type { PdfVersion } from '../lib/pdf';

export type DefenseStatus = 'scheduled' | 'held' | 'report_submitted' | 'archived';

export interface Examiner {
  teacherId: string;
  role: 'president' | 'member';
}

/** Rôle d'une personne attendue à une soutenance ; l'encadrant est membre du jury de droit. */
export type SeatRole = Examiner['role'] | 'student' | 'supervisor';

export interface DefenseSlot {
  id: string;
  roomId: string;
  startsAt: string;
  endsAt: string;
  defenseId: string | null;
}

export interface Defense {
  id: string;
  assignmentId: string;
  studentId: string;
  supervisorId: string;
  subjectId: string;
  subjectTitle: string;
  academicYear: string;
  status: DefenseStatus;
  slot: DefenseSlot;
  /** Le président d'abord. */
  examiners: Examiner[];
  scheduledBy: string;
  heldAt: string | null;
  archivedAt: string | null;
  /** Dernière version du rapport. */
  report: PdfVersion | null;
  createdAt: string;
  updatedAt: string;
}

/** Élément de `detail.conflicts` d'une erreur `PFE_STAGES_DEFENSE_CONFLICT`. */
export interface DefenseConflict {
  kind: 'room' | 'student' | 'supervisor' | 'jury';
  personId: string | null;
  /** Rôle tenu dans l'autre soutenance. */
  role: SeatRole | null;
  defenseId: string;
  roomId: string;
  startsAt: string;
  endsAt: string;
}

export interface ProposedDefense {
  assignmentId: string;
  studentId: string;
  supervisorId: string;
  subjectTitle: string;
  slot: DefenseSlot;
  examiners: Examiner[];
}

export type UnplacedReason =
  'file_incomplete' | 'defense_exists' | 'no_slot' | 'not_enough_examiners';

export interface DefenseProposal {
  proposals: ProposedDefense[];
  unplaced: {
    assignmentId: string;
    studentId: string;
    subjectTitle: string;
    reason: UnplacedReason;
  }[];
}
