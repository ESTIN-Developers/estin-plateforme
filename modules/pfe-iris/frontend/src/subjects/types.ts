export type SubjectStatus =
  'draft' | 'submitted' | 'in_review' | 'validated' | 'to_revise' | 'rejected' | 'closed';

export interface SubjectWrite {
  title: string;
  description: string;
  problem: string;
  objectives: string;
  expectedResults: string;
  technologies: string[];
  domain: string;
  prerequisites: string | null;
  constraints: string | null;
  capacity: number | null;
}

export interface Subject extends SubjectWrite {
  id: string;
  status: SubjectStatus;
  supervisorId: string;
  academicYearId: string;
  activeAssignmentsCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface SubjectListResponse {
  data: Subject[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export interface SubjectEvent {
  id: string;
  subjectId: string;
  fromStatus: string | null;
  toStatus: string;
  actorId: string;
  comment: string | null;
  createdAt: string;
}

export interface SubjectHistoryResponse {
  data: SubjectEvent[];
}
