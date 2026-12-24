import { apiGet, apiSend } from './ui';
import { downloadFile, sendMultipart } from './file-transfer';

/**
 * Client typé de l'API du module PFE : une fonction par opération de
 * `modules/pfe/contracts/openapi.yaml` (même nom que son `operationId`), types écrits à partir des
 * schémas du contrat. Toute erreur est une `ApiClientError` du kit (`./ui` : `status`, `code`,
 * `message`, `detail`). Les dépôts et téléchargements de fichiers passent par `./file-transfer`.
 *
 * Ce fichier n'exporte que des types et des fonctions : les tests des pages le remplacent par
 * `vi.mock('…/api')`.
 */

const BASE = '/api/v1/pfe';

type QueryValue = string | number | boolean | null | undefined;

/** `?a=1&b=x` sans les paramètres absents ou vides. */
function query(params: Record<string, QueryValue> = {}): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.append(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

const seg = (value: string | number) => encodeURIComponent(String(value));

// ---------------------------------------------------------------- Schémas communs

export interface Pagination {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

export interface Paginated<T> {
  data: T[];
  pagination: Pagination;
}

export interface PageQuery {
  page?: number;
  pageSize?: number;
}

/** Personne résolue via le référentiel ; noms `null` si inconnue ou référentiel injoignable. */
export interface Person {
  id: string;
  firstName: string | null;
  lastName: string | null;
}

export interface Check {
  code: string;
  ok: boolean;
  message: string;
  detail?: unknown;
}

export interface ReasonInput {
  reason: string;
}

export interface DataList<T> {
  data: T[];
}

// ---------------------------------------------------------------- Campagne

export type CampaignStatus = 'open' | 'closed';
export type CampaignPhase =
  'proposals' | 'review' | 'applications' | 'assignment' | 'defenses' | 'closed';

export interface CampaignInput {
  proposalsDeadline: string;
  subjectsPublication: string;
  applicationsOpening: string;
  applicationsClosing: string;
  maxApplicationsPerStudent: number;
  minSubjectsPerTeacher: number;
  maxSubjectsPerTeacher: number;
  maxStudentsPerSubject: number;
  defenseDurationMinutes: number;
  maxThesisSizeMb: number;
  maxDocumentSizeMb: number;
  documentReplacementAllowed: boolean;
}

export interface Campaign extends CampaignInput {
  id: number;
  /** Année des soutenances (2027 pour la campagne 2026-2027). */
  year: number;
  status: CampaignStatus;
  currentPhase?: CampaignPhase;
}

/** Identifiant de campagne, ou `current` pour la campagne en cours. */
export type CampaignId = number | 'current';

export interface DefenseSlotInput {
  date: string;
  start: string;
  end: string;
}

export interface DefenseSlot extends DefenseSlotInput {
  id: number;
  defenseCount?: number;
}

export interface TimeSlot {
  start: string;
  end: string;
  free: boolean;
}

export interface DefenseDay {
  date: string;
  slots: DefenseSlot[];
  freeTimeSlots?: TimeSlot[];
}

// ---------------------------------------------------------------- Sujets

export type SubjectStatus =
  'draft' | 'submitted' | 'in-review' | 'changes-requested' | 'validated' | 'rejected' | 'closed';

/** Corps de createSubject / updateSubject : champ absent inchangé, `null` ou vide pour le vider. */
export interface SubjectInput {
  title?: string | null;
  domain?: string | null;
  description?: string | null;
  problemStatement?: string | null;
  expectedResults?: string[] | null;
  technologies?: string[] | null;
  skills?: string | null;
  conditions?: string | null;
  capacity?: number;
  submit?: boolean;
}

export interface SubjectSummary {
  ref: string;
  title: string | null;
  domain?: string | null;
  status: SubjectStatus;
  supervisor: Person;
  capacity?: number | null;
  placesLeft?: number;
  applicationCount?: number;
  updatedAt?: string;
}

export interface Subject extends SubjectSummary {
  description?: string | null;
  problemStatement?: string | null;
  expectedResults?: string[] | null;
  technologies?: string[] | null;
  skills?: string | null;
  conditions?: string | null;
  changeRequest?: { remark?: string; dueDate?: string } | null;
  rejectionReason?: string | null;
}

export type SubjectPage = Paginated<SubjectSummary>;

export type SubjectReviewTab = 'to-review' | 'changes-requested' | 'validated' | 'rejected';

export interface CatalogQuery extends PageQuery {
  q?: string;
  domain?: string;
  /** `open` : seulement les sujets qui ont encore des places. */
  availability?: 'open';
}

export interface Eligibility {
  eligible: boolean;
  /** Raisons du refus, en français. */
  reasons?: string[];
}

export interface SubjectChangeRequestInput {
  remark: string;
  /** Date limite de resoumission (AAAA-MM-JJ). */
  dueDate: string;
}

// ---------------------------------------------------------------- Candidatures et affectations

export type ApplicationStatus = 'pending' | 'accepted' | 'rejected' | 'withdrawn';

export interface Application {
  id: number;
  status: ApplicationStatus;
  subject: SubjectSummary;
  student: Person;
  message?: string | null;
  rejectionReason?: string | null;
  createdAt?: string;
}

export interface ApplicationInput {
  subjectRef: string;
  message?: string;
  /** L'étudiant accepte les conditions particulières du sujet. */
  conditionsAccepted?: boolean;
}

export interface Assignment {
  id: number;
  studentId: string;
  subjectRef: string;
  projectId?: number;
  createdAt?: string;
}

export type AssignmentState = 'assigned' | 'pending' | 'unassigned';

/**
 * Pourquoi une affectation ne peut plus être annulée : soutenance programmée, soutenance tenue
 * (rapport déposé), pièces déposées.
 */
export type CancellationBlocker = 'defense-scheduled' | 'defense-held' | 'documents';

export interface AssignmentRow {
  student: Person;
  promotionId?: string | null;
  state: AssignmentState;
  assignment?: Assignment | null;
  supervisor?: Person | null;
  pendingApplications?: number;
  /** `null` ou absent : annulable (l'API vérifie de nouveau à l'annulation). */
  cancellationBlocker?: CancellationBlocker | null;
}

export interface AssignmentQuery extends PageQuery {
  q?: string;
  promotionId?: string;
  teacherId?: string;
  state?: AssignmentState | 'all';
}

// ---------------------------------------------------------------- Dossiers et pièces

export type DocumentType = 'authorization' | 'thesis' | 'plagiarism-report' | 'defense-report';

/** Pièces déposées depuis le dossier (le rapport de soutenance se dépose depuis la soutenance). */
export type UploadableDocumentType = Exclude<DocumentType, 'defense-report'>;

export interface ProjectDocument {
  id: number;
  type: DocumentType;
  version: number;
  /** Nom généré, `<cote>_<pièce>_v<version>.pdf`. */
  fileName: string;
  size: number;
  uploadedAt: string;
  uploadedBy: Person;
}

export interface ProjectSummary {
  /** Identifiant du dossier (celui de l'affectation). */
  id: number;
  student: Person;
  subject: SubjectSummary;
  supervisor?: Person;
  /** Les trois pièces obligatoires sont déposées. */
  complete: boolean;
  missingDocuments?: DocumentType[];
  defenseRef?: string | null;
}

export interface Project extends ProjectSummary {
  /** Toutes les versions de toutes les pièces (par pièce, la plus récente d'abord). */
  documents?: ProjectDocument[];
  defense?: Defense | null;
}

export type ProjectFilter = 'all' | 'complete' | 'incomplete' | 'scheduled';

export interface ProjectQuery extends PageQuery {
  filter?: ProjectFilter;
  q?: string;
}

export interface ProjectDocumentUpload {
  type: UploadableDocumentType;
  file: Blob;
  /** Autorisation : l'encadrant atteste que le travail est prêt. */
  attestation?: boolean;
}

// ---------------------------------------------------------------- Soutenances et jurys

export type JuryRole = 'president' | 'examiner' | 'supervisor';
export type JuryDecision = 'passed' | 'passed-with-corrections' | 'deferred';
export type DefenseStatus = 'scheduled' | 'report-filed' | 'archived';

export interface JuryMember extends Person {
  role: JuryRole;
}

export interface Defense {
  ref: string;
  status: DefenseStatus;
  projectId: number;
  student?: Person;
  subject?: SubjectSummary;
  start: string;
  end: string;
  room: { id: string; label?: string | null };
  jury: JuryMember[];
  /** Rôle de l'enseignant connecté dans le jury, s'il y siège. */
  myRole?: JuryRole | null;
  decision?: JuryDecision | null;
  grade?: number | null;
  remarks?: string | null;
}

export interface DayPlanning {
  date: string | null;
  defenses: Defense[];
}

export interface DefenseScheduleInput {
  date: string;
  start: string;
  roomId: string;
  presidentId: string;
  examinerId: string;
  remarks?: string;
}

export interface DefenseScheduleRequest extends DefenseScheduleInput {
  projectId: number;
}

export interface DefenseVerification {
  ok: boolean;
  checks: Check[];
  start?: string;
  end?: string;
}

export interface RoomAvailability {
  roomId: string;
  label?: string | null;
  capacity?: number | null;
  available: boolean;
  equipment?: string | null;
  remark?: string | null;
}

export interface RoomAvailabilityInput {
  available: boolean;
  equipment?: string;
  remark?: string;
}

export interface DefenseAvailability {
  slots: TimeSlot[];
  rooms: RoomAvailability[];
  jurors: Person[];
  planning: DayPlanning;
}

export interface DefenseReportUpload {
  decision: JuryDecision;
  /** Note sur 20 ; absente = aucune note. */
  grade?: number | string;
  file: Blob;
}

export interface JuryEligibility {
  teacherId: string;
  /** Noms lus dans le référentiel (`null` s'il est injoignable), même pour un enseignant retiré. */
  teacher: Person;
  allowed: boolean;
}

// ---------------------------------------------------------------- Tableaux de bord

export interface StudentDashboard {
  kind: 'student';
  /** Campagne en cours ; absente s'il n'y en a pas. */
  campaign?: Campaign;
  applications?: Application[];
  assignment?: Assignment | null;
  /**
   * L'étudiant peut candidater (N-4) : dernière année (R46), non affecté, candidatures ouvertes ;
   * faux si le référentiel ne répond pas. Absent (API antérieure à 0.2.2) : comme faux.
   */
  canApply?: boolean;
}

export interface TeacherDashboard {
  kind: 'teacher';
  /** `pendingApplications`, `subjectsToRevise`, `authorizationsToUpload`, `reportsToFile`. */
  toDo?: Record<string, number>;
  upcomingDefenses?: Defense[];
}

export interface AdministrationDashboard {
  kind: 'administration';
  indicators?: Record<string, number>;
  pendingActions?: { code: string; count: number }[];
}

export type Dashboard = StudentDashboard | TeacherDashboard | AdministrationDashboard;
export type DashboardKind = Dashboard['kind'];

/** Nombres affichés dans le menu ; `notifications` (avis non lus) toujours présent. */
export type DashboardCounters = Record<string, number>;

// ---------------------------------------------------------------- Journal et avis

export type ActivityCategory =
  'subject' | 'assignment' | 'document' | 'defense' | 'access' | 'account' | 'setting';

export interface ActivityEntry {
  id: number;
  category: ActivityCategory;
  action: string;
  at: string;
  person: Person | null;
  target?: string | null;
  detail?: string | null;
}

export interface ActivityLogQuery extends PageQuery {
  q?: string;
  category?: ActivityCategory;
  /** AAAA-MM-JJ. */
  since?: string;
}

export interface Notification {
  id: number;
  /** Clé de `NotificationSettings`, ou `RAPPEL_PIECE`. */
  event: string;
  /** Texte de l'avis, en français. */
  message: string;
  /** Chemin de la page du module concernée (`/pfe/…`). */
  link?: string | null;
  createdAt: string;
  read: boolean;
}

export type NotificationSettingKey =
  | 'SUJET_DECISION'
  | 'CANDIDATURE_NOUVELLE'
  | 'SUJET_A_VERIFIER'
  | 'CANDIDATURE_DECISION'
  | 'CANDIDATURE_RETIREE'
  | 'AFFECTATION_ANNULEE'
  | 'AUTORISATION_DEPOSEE'
  | 'PIECE_DEPOSEE'
  | 'DOSSIER_COMPLET'
  | 'SOUTENANCE_PROGRAMMEE'
  | 'RAPPORT_DEPOSE'
  | 'RAPPORT_SUIVI'
  | 'DOSSIER_ARCHIVE';

export interface NotificationSettings {
  events: { key: NotificationSettingKey; enabled: boolean }[];
}

// ================================================================ Opérations

// ---------------------------------------------------------------- Santé
export const getHealth = () => apiGet<{ status: 'ok' }>(`${BASE}/health`);

// ---------------------------------------------------------------- Campagne
export const getCurrentCampaign = () => apiGet<Campaign>(`${BASE}/campaigns/current`);

export const updateCurrentCampaign = (input: CampaignInput) =>
  apiSend<Campaign>('PUT', `${BASE}/campaigns/current`, input);

export const listDefenseSlots = (campaignId: CampaignId = 'current') =>
  apiGet<DataList<DefenseDay>>(`${BASE}/campaigns/${seg(campaignId)}/defense-slots`);

export const createDefenseSlot = (input: DefenseSlotInput, campaignId: CampaignId = 'current') =>
  apiSend<DefenseSlot>('POST', `${BASE}/campaigns/${seg(campaignId)}/defense-slots`, input);

export const deleteDefenseSlot = (slotId: number, campaignId: CampaignId = 'current') =>
  apiSend<void>('DELETE', `${BASE}/campaigns/${seg(campaignId)}/defense-slots/${seg(slotId)}`);

// ---------------------------------------------------------------- Sujets
export const listSubjectsForReview = (params: { tab?: SubjectReviewTab } & PageQuery = {}) =>
  apiGet<SubjectPage>(`${BASE}/subjects${query({ ...params })}`);

export const createSubject = (input: SubjectInput) =>
  apiSend<Subject>('POST', `${BASE}/subjects`, input);

export const listCatalogSubjects = (params: CatalogQuery = {}) =>
  apiGet<SubjectPage>(`${BASE}/subjects/catalog${query({ ...params })}`);

export const listCatalogDomains = () =>
  apiGet<DataList<string>>(`${BASE}/subjects/catalog/domains`);

export const listMySubjects = () => apiGet<DataList<SubjectSummary>>(`${BASE}/subjects/mine`);

export const getSubject = (ref: string) => apiGet<Subject>(`${BASE}/subjects/${seg(ref)}`);

export const updateSubject = (ref: string, input: SubjectInput) =>
  apiSend<Subject>('PATCH', `${BASE}/subjects/${seg(ref)}`, input);

export const deleteSubject = (ref: string) =>
  apiSend<void>('DELETE', `${BASE}/subjects/${seg(ref)}`);

export const listSubjectChecks = (ref: string) =>
  apiGet<DataList<Check>>(`${BASE}/subjects/${seg(ref)}/checks`);

export const listSubjectHistory = (ref: string) =>
  apiGet<DataList<ActivityEntry>>(`${BASE}/subjects/${seg(ref)}/history`);

export const getSubjectEligibility = (ref: string) =>
  apiGet<Eligibility>(`${BASE}/subjects/${seg(ref)}/eligibility`);

export const submitSubject = (ref: string) =>
  apiSend<Subject>('POST', `${BASE}/subjects/${seg(ref)}/submission`);

export const startSubjectReview = (ref: string) =>
  apiSend<Subject>('POST', `${BASE}/subjects/${seg(ref)}/review`);

export const validateSubject = (ref: string) =>
  apiSend<Subject>('POST', `${BASE}/subjects/${seg(ref)}/validation`);

export const requestSubjectChanges = (ref: string, input: SubjectChangeRequestInput) =>
  apiSend<Subject>('POST', `${BASE}/subjects/${seg(ref)}/change-request`, input);

export const rejectSubject = (ref: string, input: { reason: string }) =>
  apiSend<Subject>('POST', `${BASE}/subjects/${seg(ref)}/rejection`, input);

export const closeSubject = (ref: string) =>
  apiSend<void>('POST', `${BASE}/subjects/${seg(ref)}/closure`);

// ---------------------------------------------------------------- Candidatures
export const createApplication = (input: ApplicationInput) =>
  apiSend<Application>('POST', `${BASE}/applications`, input);

export const listMyApplications = () => apiGet<DataList<Application>>(`${BASE}/applications/mine`);

export const listReceivedApplications = (
  params: { subjectRef?: string; status?: ApplicationStatus } = {},
) => apiGet<DataList<Application>>(`${BASE}/applications/received${query({ ...params })}`);

export const withdrawApplication = (applicationId: number) =>
  apiSend<Application>('POST', `${BASE}/applications/${seg(applicationId)}/withdrawal`);

export const acceptApplication = (applicationId: number) =>
  apiSend<Assignment>('POST', `${BASE}/applications/${seg(applicationId)}/acceptance`);

export const rejectApplication = (applicationId: number, input: { reason?: string } = {}) =>
  apiSend<void>('POST', `${BASE}/applications/${seg(applicationId)}/rejection`, input);

// ---------------------------------------------------------------- Affectations
export const listAssignments = (params: AssignmentQuery = {}) =>
  apiGet<Paginated<AssignmentRow>>(`${BASE}/assignments${query({ ...params })}`);

export const listAssignmentChecks = () => apiGet<DataList<Check>>(`${BASE}/assignments/checks`);

/** Fait enregistrer `etat_affectations_<AAAA-MM-JJ>.pdf|xlsx`. */
export const exportAssignments = (
  params: { format: 'pdf' | 'xlsx' } & Omit<AssignmentQuery, 'page' | 'pageSize'>,
) =>
  downloadFile(
    `${BASE}/assignments/export${query({ ...params })}`,
    `etat_affectations.${params.format}`,
  );

export const cancelAssignment = (assignmentId: number, input: ReasonInput) =>
  apiSend<void>('POST', `${BASE}/assignments/${seg(assignmentId)}/cancellation`, input);

// ---------------------------------------------------------------- Dossiers et pièces
export const listProjects = (params: ProjectQuery = {}) =>
  apiGet<Paginated<ProjectSummary>>(`${BASE}/projects${query({ ...params })}`);

export const getMyProject = () => apiGet<{ project: Project | null }>(`${BASE}/projects/mine`);

export const listSupervisedProjects = () =>
  apiGet<DataList<ProjectSummary>>(`${BASE}/projects/supervised`);

export const getProject = (projectId: number) =>
  apiGet<Project>(`${BASE}/projects/${seg(projectId)}`);

/** Dépôt d'une nouvelle version d'une pièce (PDF), en `multipart/form-data`. */
export function uploadProjectDocument(projectId: number, upload: ProjectDocumentUpload) {
  const form = new FormData();
  form.append('type', upload.type);
  if (upload.attestation !== undefined) form.append('attestation', String(upload.attestation));
  form.append('file', upload.file);
  return sendMultipart<ProjectDocument>(`${BASE}/projects/${seg(projectId)}/documents`, form);
}

export const sendProjectReminder = (projectId: number) =>
  apiSend<{ recipients: string[] }>('POST', `${BASE}/projects/${seg(projectId)}/reminder`);

/** Fait enregistrer la pièce (accès contrôlé et journalisé par l'API). */
export const downloadDocument = (documentId: number) =>
  downloadFile(`${BASE}/documents/${seg(documentId)}/file`, `piece-${documentId}.pdf`);

// ---------------------------------------------------------------- Soutenances
export const listDefenses = (params: { date?: string } = {}) =>
  apiGet<DayPlanning>(`${BASE}/defenses${query({ ...params })}`);

export const scheduleDefense = (input: DefenseScheduleRequest) =>
  apiSend<Defense>('POST', `${BASE}/defenses`, input);

export const getDefenseAvailability = (params: { date?: string } = {}) =>
  apiGet<DefenseAvailability>(`${BASE}/defenses/availability${query({ ...params })}`);

export const verifyDefenseSchedule = (
  input: DefenseScheduleRequest,
  params: { excludeRef?: string } = {},
) =>
  apiSend<DefenseVerification>(
    'POST',
    `${BASE}/defenses/verification${query({ ...params })}`,
    input,
  );

export const getDefense = (ref: string) => apiGet<Defense>(`${BASE}/defenses/${seg(ref)}`);

export const rescheduleDefense = (ref: string, input: DefenseScheduleInput) =>
  apiSend<Defense>('PATCH', `${BASE}/defenses/${seg(ref)}`, input);

export const cancelDefense = (ref: string, input: ReasonInput) =>
  apiSend<void>('POST', `${BASE}/defenses/${seg(ref)}/cancellation`, input);

/** Dépôt du rapport de soutenance (PDF), de la décision et de la note, en `multipart/form-data`. */
export function uploadDefenseReport(ref: string, upload: DefenseReportUpload) {
  const form = new FormData();
  form.append('decision', upload.decision);
  if (upload.grade !== undefined && upload.grade !== '') form.append('grade', String(upload.grade));
  form.append('file', upload.file);
  return sendMultipart<Defense>(`${BASE}/defenses/${seg(ref)}/report`, form);
}

export const archiveDefense = (ref: string) =>
  apiSend<Defense>('POST', `${BASE}/defenses/${seg(ref)}/archive`);

// ---------------------------------------------------------------- Jurys et salles
export const listMyJuries = () => apiGet<DataList<Defense>>(`${BASE}/juries/mine`);

export const listJuryEligibility = () =>
  apiGet<DataList<JuryEligibility>>(`${BASE}/juries/eligibility`);

export const setJuryEligibility = (teacherId: string, input: { allowed: boolean }) =>
  apiSend<JuryEligibility>('PUT', `${BASE}/juries/eligibility/${seg(teacherId)}`, input);

export const listRoomsAvailability = () =>
  apiGet<DataList<RoomAvailability>>(`${BASE}/rooms-availability`);

export const setRoomAvailability = (roomId: string, input: RoomAvailabilityInput) =>
  apiSend<RoomAvailability>('PUT', `${BASE}/rooms-availability/${seg(roomId)}`, input);

// ---------------------------------------------------------------- Tableaux de bord
export const getDashboard = () => apiGet<Dashboard>(`${BASE}/dashboard`);

export const getDashboardCounters = () => apiGet<DashboardCounters>(`${BASE}/dashboard/counters`);

/** Fait enregistrer `indicateurs_pfe.xlsx`. */
export const exportDashboard = () =>
  downloadFile(`${BASE}/dashboard/export`, 'indicateurs_pfe.xlsx');

// ---------------------------------------------------------------- Journal
export const listActivityLog = (params: ActivityLogQuery = {}) =>
  apiGet<Paginated<ActivityEntry>>(`${BASE}/activity-log${query({ ...params })}`);

/** Fait enregistrer `journal_pfe.csv`. */
export const exportActivityLog = (params: Omit<ActivityLogQuery, 'page' | 'pageSize'> = {}) =>
  downloadFile(`${BASE}/activity-log/export${query({ ...params })}`, 'journal_pfe.csv');

// ---------------------------------------------------------------- Avis
export const listNotifications = (params: PageQuery = {}) =>
  apiGet<Paginated<Notification>>(`${BASE}/notifications${query({ ...params })}`);

export const markAllNotificationsRead = () => apiSend<void>('POST', `${BASE}/notifications/read`);

export const markNotificationRead = (notificationId: number) =>
  apiSend<void>('POST', `${BASE}/notifications/${seg(notificationId)}/read`);

export const getNotificationSettings = () =>
  apiGet<NotificationSettings>(`${BASE}/notifications/settings`);

export const updateNotificationSettings = (input: NotificationSettings) =>
  apiSend<NotificationSettings>('PUT', `${BASE}/notifications/settings`, input);
