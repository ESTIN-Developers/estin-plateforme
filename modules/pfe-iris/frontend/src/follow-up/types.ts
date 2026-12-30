import type { Application } from '../applications/types';
import type { Assignment } from '../assignments/types';

export type ExportReportType = 'assignments' | 'subjects' | 'dossiers' | 'defenses';
export type ExportFormat = 'xlsx' | 'pdf';

export interface ExportFilters {
  academicYearId?: string;
  status?: string;
  departmentId?: string;
  complete?: boolean | string;
  q?: string;
}

export interface DashboardTodoItem {
  label: string;
  count: number;
  link: string;
}

export interface DashboardResponse {
  role: 'administration' | 'teacher' | 'department-head' | 'student';
  academicYearId: string;
  metrics: Record<string, number>;
  todo: DashboardTodoItem[];
}

export interface NotificationItem {
  id: string;
  type: string;
  message: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationListResponse {
  data: NotificationItem[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export interface UnassignedStudentItem {
  studentId: string;
  firstName: string;
  lastName: string;
  level: string;
  departmentId: string;
  pendingApplications: number;
  acceptedApplications: number;
}

export interface UnassignedStudentsResponse {
  data: UnassignedStudentItem[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export type AnomalyCode =
  | 'ACCEPTED_APPLICATION_WHILE_ASSIGNED'
  | 'ASSIGNMENT_ON_CLOSED_SUBJECT'
  | 'CAPACITY_EXCEEDED'
  | 'INACTIVE_STUDENT';

export interface StudentAnomaly {
  code: AnomalyCode;
  message: string;
}

export interface StudentSummaryResponse {
  studentId: string;
  applications: Application[];
  assignment: Assignment | null;
  anomalies: StudentAnomaly[];
}

export const METRIC_LABELS: Record<string, string> = {
  subjectsTotal: 'Sujets total',
  subjectsPendingReview: 'Sujets à examiner',
  subjectsValidated: 'Sujets validés',
  subjectsClosed: 'Sujets clôturés',
  applicationsPending: 'Candidatures en attente',
  activeAssignments: 'Affectations actives',
  completeDossiers: 'Dossiers complets',
  incompleteDossiers: 'Dossiers incomplets',
  defensesScheduled: 'Soutenances programmées',
  defensesHeld: 'Soutenances tenues',
  defensesReportSubmitted: 'Rapports déposés',
  unreadNotifications: 'Notifications non lues',
  mySubjects: 'Mes sujets',
  mySubjectsToRevise: 'Sujets à modifier',
  pendingApplications: 'Candidatures reçues',
  supervisedStudents: 'Étudiants encadrés',
  authorizationsPending: 'Autorisations à déposer',
  juryDefenses: 'Soutenances (jury)',
  reportsToSubmit: 'Rapports à déposer',
  activeApplications: 'Candidatures actives',
  assigned: 'Affectation active',
  documentsDeposited: 'Documents déposés',
  documentsMissing: 'Documents manquants',
  defenseScheduled: 'Soutenance programmée',
};

export const ANOMALY_LABELS: Record<AnomalyCode, string> = {
  ACCEPTED_APPLICATION_WHILE_ASSIGNED: 'Candidature acceptée ailleurs',
  ASSIGNMENT_ON_CLOSED_SUBJECT: 'Affectation sur sujet clôturé',
  CAPACITY_EXCEEDED: 'Capacité du sujet dépassée',
  INACTIVE_STUDENT: 'Étudiant inactif',
};
