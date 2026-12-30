export type AssignmentStatus = 'active' | 'cancelled';

export interface Assignment {
  id: string;
  subjectId: string;
  studentId: string;
  supervisorId: string;
  academicYearId: string;
  status: AssignmentStatus;
  cancelledReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AssignmentListResponse {
  data: Assignment[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}
