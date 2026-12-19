import { ApiClientError } from '../ui';
import { waitFor } from '@testing-library/react';
import type {
  ActivityEntry,
  Application,
  AssignmentRow,
  Campaign,
  Defense,
  DefenseDay,
  Notification,
  NotificationSettings,
  Paginated,
  Person,
  Project,
  ProjectDocument,
  ProjectSummary,
  RoomAvailability,
  Subject,
  SubjectSummary,
} from '../api';

/** Données fictives des tests des pages (aucune donnée réelle, loi 18-07). */

export const teacher: Person = { id: 'ens-0007', firstName: 'Samia', lastName: 'Belkacem' };
export const unnamedTeacher: Person = { id: 'ens-0099', firstName: null, lastName: null };
export const student: Person = { id: 'etu-0042', firstName: 'Yacine', lastName: 'Haddad' };

export function subjectSummary(overrides: Partial<SubjectSummary> = {}): SubjectSummary {
  return {
    ref: 'PFE-2027-014',
    title: 'Détection d’anomalies dans les réseaux industriels',
    domain: 'Sécurité',
    status: 'validated',
    supervisor: teacher,
    capacity: 2,
    placesLeft: 1,
    applicationCount: 3,
    ...overrides,
  };
}

export function subject(overrides: Partial<Subject> = {}): Subject {
  return {
    ...subjectSummary(),
    description: 'Surveiller le trafic d’un atelier pour repérer les comportements anormaux.',
    problemStatement: 'Comment détecter tôt une intrusion sans gêner la production ?',
    expectedResults: ['Prototype de détection', 'Rapport d’évaluation'],
    technologies: ['Python', 'Kafka'],
    skills: 'Réseaux, apprentissage automatique',
    conditions: null,
    ...overrides,
  };
}

export function application(overrides: Partial<Application> = {}): Application {
  return {
    id: 11,
    status: 'pending',
    subject: subjectSummary(),
    student,
    message: null,
    rejectionReason: null,
    createdAt: '2027-01-21T09:30:00Z',
    ...overrides,
  };
}

export function notification(overrides: Partial<Notification> = {}): Notification {
  return {
    id: 5,
    event: 'CANDIDATURE_DECISION',
    message: 'Votre candidature au sujet PFE-2027-014 est acceptée.',
    link: '/pfe/etudiant/candidatures',
    createdAt: '2027-02-01T08:00:00Z',
    read: false,
    ...overrides,
  };
}

export function projectDocument(overrides: Partial<ProjectDocument> = {}): ProjectDocument {
  return {
    id: 31,
    type: 'authorization',
    version: 1,
    fileName: 'PFE-2027-014_autorisation_v1.pdf',
    size: 245_760,
    uploadedAt: '2027-05-02T10:00:00Z',
    uploadedBy: teacher,
    ...overrides,
  };
}

export function project(overrides: Partial<Project> = {}): Project {
  return {
    id: 7,
    student,
    subject: subjectSummary({ status: 'closed', placesLeft: 0 }),
    supervisor: teacher,
    complete: false,
    missingDocuments: ['thesis', 'plagiarism-report'],
    defenseRef: null,
    documents: [projectDocument()],
    defense: null,
    ...overrides,
  };
}

export function projectSummary(overrides: Partial<ProjectSummary> = {}): ProjectSummary {
  return {
    id: 7,
    student,
    subject: subjectSummary({ status: 'closed', placesLeft: 0 }),
    supervisor: teacher,
    complete: false,
    missingDocuments: ['thesis', 'plagiarism-report'],
    defenseRef: null,
    ...overrides,
  };
}

/** Campagne ouverte, en phase de propositions. */
export function campaign(overrides: Partial<Campaign> = {}): Campaign {
  return {
    id: 3,
    year: 2027,
    status: 'open',
    currentPhase: 'proposals',
    proposalsDeadline: '2026-11-30',
    subjectsPublication: '2027-01-10',
    applicationsOpening: '2027-01-15',
    applicationsClosing: '2027-02-05',
    maxApplicationsPerStudent: 3,
    minSubjectsPerTeacher: 1,
    maxSubjectsPerTeacher: 4,
    maxStudentsPerSubject: 2,
    defenseDurationMinutes: 60,
    maxThesisSizeMb: 20,
    maxDocumentSizeMb: 10,
    documentReplacementAllowed: true,
    ...overrides,
  };
}

export const president: Person = { id: 'ens-0002', firstName: 'Nadia', lastName: 'Ouali' };

/** Soutenance passée (le rapport peut être déposé), présidée par `president`. */
export function defense(overrides: Partial<Defense> = {}): Defense {
  return {
    ref: 'S-0412',
    status: 'scheduled',
    projectId: 7,
    student,
    subject: subjectSummary({ status: 'closed', placesLeft: 0 }),
    start: '2026-06-15T08:00:00Z',
    end: '2026-06-15T09:00:00Z',
    room: { id: 'sal-c101', label: 'Salle C101' },
    jury: [
      { ...president, role: 'president' },
      { ...unnamedTeacher, role: 'examiner' },
      { ...teacher, role: 'supervisor' },
    ],
    myRole: 'president',
    decision: null,
    grade: null,
    remarks: null,
    ...overrides,
  };
}

export function activityEntry(overrides: Partial<ActivityEntry> = {}): ActivityEntry {
  return {
    id: 1,
    category: 'subject',
    action: 'Sujet soumis',
    at: '2026-11-20T10:00:00Z',
    person: teacher,
    target: 'PFE-2027-014',
    detail: null,
    ...overrides,
  };
}

/** Personnel administratif : inconnu du référentiel, jamais nommé. */
export const staff: Person = { id: 'adm-0001', firstName: null, lastName: null };

/** Ligne de l'état des affectations : étudiant affecté au sujet PFE-2027-014. */
export function assignmentRow(overrides: Partial<AssignmentRow> = {}): AssignmentRow {
  return {
    student,
    promotionId: 'pro-2026-3cs-ia',
    state: 'assigned',
    assignment: {
      id: 4,
      studentId: student.id,
      subjectRef: 'PFE-2027-014',
      projectId: 4,
      createdAt: '2027-02-10T09:00:00Z',
    },
    supervisor: teacher,
    pendingApplications: 0,
    ...overrides,
  };
}

export function roomAvailability(overrides: Partial<RoomAvailability> = {}): RoomAvailability {
  return {
    roomId: 'sal-c101',
    label: 'Salle C101',
    capacity: 40,
    available: true,
    equipment: 'Vidéoprojecteur',
    remark: null,
    ...overrides,
  };
}

/** Jour de soutenances avec une plage de 08:30 à 12:00 (une soutenance programmée). */
export function defenseDay(overrides: Partial<DefenseDay> = {}): DefenseDay {
  return {
    date: '2027-06-15',
    slots: [{ id: 21, date: '2027-06-15', start: '08:30', end: '12:00', defenseCount: 1 }],
    freeTimeSlots: [
      { start: '08:30', end: '09:30', free: false },
      { start: '09:00', end: '10:00', free: true },
      { start: '09:30', end: '10:30', free: true },
    ],
    ...overrides,
  };
}

/** Réglages des avis : les 13 événements, tous actifs sauf ceux donnés. */
export function notificationSettings(disabled: string[] = []): NotificationSettings {
  const keys = [
    'SUJET_DECISION',
    'CANDIDATURE_NOUVELLE',
    'SUJET_A_VERIFIER',
    'CANDIDATURE_DECISION',
    'CANDIDATURE_RETIREE',
    'AFFECTATION_ANNULEE',
    'AUTORISATION_DEPOSEE',
    'PIECE_DEPOSEE',
    'DOSSIER_COMPLET',
    'SOUTENANCE_PROGRAMMEE',
    'RAPPORT_DEPOSE',
    'RAPPORT_SUIVI',
    'DOSSIER_ARCHIVE',
  ] as const;
  return { events: keys.map((key) => ({ key, enabled: !disabled.includes(key) })) };
}

export function pageOf<T>(data: T[], page = 1, totalPages = 1): Paginated<T> {
  return {
    data,
    pagination: { page, pageSize: 25, totalItems: data.length, totalPages },
  };
}

export function apiError(status: number, code: string, message: string): ApiClientError {
  return new ApiClientError(status, { code, message, detail: null });
}

/** Refus de l'API avec un `detail` donné (conflit de programmation…). */
export function apiErrorWithDetail(
  status: number,
  code: string,
  message: string,
  detail: unknown,
): ApiClientError {
  return new ApiClientError(status, { code, message, detail } as never);
}

export function validationError(fields: { path: string; message: string }[]): ApiClientError {
  return new ApiClientError(422, {
    code: 'VALIDATION_FAILED',
    message: 'La requête contient des champs invalides.',
    detail: { fields: fields.map((field) => ({ ...field, rule: 'REQUIRED' })) },
  });
}

/** Message d'erreur d'un champ (`ds-field__error`). */
export function findFieldError(text: string): Promise<HTMLElement> {
  return waitFor(() => {
    const error = [...document.querySelectorAll<HTMLElement>('.ds-field__error')].find(
      (element) => element.textContent === text,
    );
    if (!error) throw new Error(`Aucune erreur de champ : ${text}`);
    return error;
  });
}

/** Attend l'`Alert` du kit de ce ton (`data-tone`) qui contient le texte. */
export function findAlert(
  tone: 'info' | 'success' | 'warning' | 'error',
  text: string,
): Promise<HTMLElement> {
  return waitFor(() => {
    const alert = [...document.querySelectorAll<HTMLElement>(`[data-tone="${tone}"]`)].find(
      (element) => element.textContent?.includes(text),
    );
    if (!alert) throw new Error(`Aucune alerte « ${tone} » contenant : ${text}`);
    return alert;
  });
}

/** Cellule d'une ligne de tableau, repérée par l'en-tête de sa colonne. */
export function cellOf(row: Element | undefined, header: string): Element | undefined {
  const headers = [...(row?.closest('table')?.querySelectorAll('thead th') ?? [])];
  return row?.children[headers.findIndex((cell) => cell.textContent === header)];
}
