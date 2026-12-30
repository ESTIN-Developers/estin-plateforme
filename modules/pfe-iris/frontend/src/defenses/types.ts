import type { DocumentType } from '../dossiers/types';

export type DefenseStatus = 'scheduled' | 'held' | 'report_submitted' | 'cancelled';

export interface JuryMember {
  teacherId: string;
  isPresident: boolean;
}

export interface Defense {
  id: string;
  assignmentId: string;
  roomId: string;
  startsAt: string;
  endsAt: string;
  status: DefenseStatus;
  jury: JuryMember[];
  cancelledReason: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DefenseListResponse {
  data: Defense[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export interface DefenseConflict {
  kind: 'room' | 'jury' | 'student' | 'supervisor' | 'eligibility' | 'unavailability';
  targetId: string;
  message: string;
}

export interface DefenseCheckResponse {
  ok: boolean;
  missingDocuments: DocumentType[];
  conflicts: DefenseConflict[];
}

export interface DefenseReportVersion {
  id: string;
  defenseId: string;
  version: number;
  fileName: string;
  sizeBytes: number;
  sha256: string;
  uploadedBy: string;
  createdAt: string;
}

export interface DefenseReportListResponse {
  data: DefenseReportVersion[];
}

export interface TimeSlot {
  id: string;
  label: string;
  startsAt: string;
  endsAt: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TimeSlotListResponse {
  data: TimeSlot[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export interface TeacherEligibility {
  teacherId: string;
  eligible: boolean;
}

export interface TeacherUnavailability {
  id: string;
  teacherId: string;
  startsAt: string;
  endsAt: string;
  reason: string | null;
  createdAt: string;
  updatedAt: string;
}
