import type { ApplicationView } from '../applications/applications.dto.js';
import type { AssignmentView } from '../assignments/assignments.dto.js';
import type { CampaignView } from '../campaigns/campaigns.dto.js';
import type { DefenseDetailView } from '../defenses/defenses.dto.js';

/**
 * Réponses des routes des tableaux de bord (contrat : tag `dashboard`, schémas StudentDashboard,
 * TeacherDashboard, AdministrationDashboard). Aucune de ces routes ne prend de paramètre ni de corps.
 *
 * Les clés des objets libres du contrat (`toDo`, `indicators`, `pendingActions[].code`, compteurs du
 * menu) sont fixées ici et décrites dans le contrat ; elles reprennent les champs de l'ancien
 * code:apps/api/src/modules/tableau-de-bord/tableau-de-bord.service.ts.
 */

/** Contenu du tableau de bord : un par rôle (R16 : celui du rôle le plus élevé). */
export type DashboardKind = 'student' | 'teacher' | 'administration';

// ------------------------------------------------------------------ Étudiant

/** Ancien `accueilEtudiant`. Sans campagne en cours : ni `campaign`, ni candidature, ni affectation. */
export interface StudentDashboardView {
  kind: 'student';
  campaign?: CampaignView;
  /** Candidatures de l'étudiant dans la campagne en cours, les plus récentes en premier. */
  applications: ApplicationView[];
  /** Affectation de l'étudiant dans la campagne en cours. */
  assignment: AssignmentView | null;
  /**
   * L'étudiant peut candidater (N-4) : dernière année (R46), non affecté, candidatures ouvertes ;
   * `false` sans campagne en cours ou si le référentiel ne répond pas.
   */
  canApply: boolean;
}

// ------------------------------------------------------------------ Enseignant

/** Clés de `toDo` (ancien `accueilEnseignant`), dans cet ordre. */
export const TEACHER_TO_DO = [
  /** Candidatures en attente sur ses sujets validés (ancien `candidaturesEnAttente`). */
  'pendingApplications',
  /** Ses sujets à modifier (ancien `sujetsAModifier`). */
  'subjectsToRevise',
  /** Dossiers qu'il encadre sans autorisation de dépôt (ancien `autorisationsADeposer`). */
  'authorizationsToUpload',
  /**
   * Soutenances passées qu'il préside, sans rapport, dossier non archivé (ancien `rapportsADeposer`),
   * toutes campagnes confondues (R38).
   */
  'reportsToFile',
] as const;
export type TeacherToDo = (typeof TEACHER_TO_DO)[number];

/** Nombre de prochaines soutenances affichées (ancien `take: 5`). */
export const UPCOMING_DEFENSES_LIMIT = 5;

/**
 * Ancien `accueilEnseignant`. Sans campagne en cours : `toDo` = `reportsToFile` seul (R38), aucune
 * soutenance à venir.
 */
export interface TeacherDashboardView {
  kind: 'teacher';
  toDo: Partial<Record<TeacherToDo, number>>;
  upcomingDefenses: DefenseDetailView[];
}

// ------------------------------------------------------------------ Scolarité

/**
 * Indicateurs de la campagne (ancien `Indicateurs`), dans l'ordre de l'ancien export, avec leur
 * libellé dans le classeur Excel.
 */
export const INDICATORS = [
  ['students', 'Étudiants concernés par le PFE'],
  ['teachers', 'Enseignants en activité'],
  ['subjectsProposed', 'Sujets proposés'],
  ['subjectsValidated', 'Sujets validés'],
  ['subjectsPublished', 'Sujets publiés'],
  ['subjectsUnderReview', 'Sujets en vérification ou soumis'],
  ['subjectsToRevise', "Sujets à modifier par l'enseignant"],
  ['subjectsRejected', 'Sujets refusés'],
  ['applications', 'Candidatures enregistrées'],
  ['assignedStudents', 'Étudiants affectés'],
  ['pendingStudents', 'Étudiants avec une candidature en attente'],
  ['studentsWithoutSubject', 'Étudiants sans sujet'],
  ['projectsInProgress', 'Projets en cours'],
  ['completeProjects', 'Dossiers complets'],
  ['incompleteProjects', 'Dossiers incomplets'],
  ['defensesScheduled', 'Soutenances programmées'],
  ['defensesHeld', 'Soutenances réalisées'],
  ['reportsFiled', 'Rapports de soutenance déposés'],
  ['archivedProjects', 'Dossiers archivés'],
] as const;
/**
 * Indicateur de la campagne. `students`, `teachers` et `studentsWithoutSubject` sont lus dans le
 * référentiel (P2) : absents s'il ne répond pas.
 */
export type Indicator = (typeof INDICATORS)[number][0];

/** Codes des actions en attente (ancien `aTraiter`), dans cet ordre. */
export const PENDING_ACTIONS = [
  /** Sujets soumis ou en vérification (ancien `sujetsAVerifier`). */
  'subjectsToReview',
  /** Étudiants sans sujet ni candidature en attente (ancien `sansSujet`) ; lu dans le référentiel. */
  'studentsWithoutSubject',
  /** Étudiants affectés qui gardent une candidature en attente (ancien `incoherences`). */
  'inconsistencies',
  /** Dossiers complets sans soutenance (ancien `dossiersAProgrammer`). */
  'projectsToSchedule',
  /** Soutenances passées sans rapport (ancien `rapportsAttendus`). */
  'reportsExpected',
] as const;
export type PendingAction = (typeof PENDING_ACTIONS)[number];

/** Ancien `admin`. Sans campagne en cours : aucun indicateur, aucune action. */
export interface AdministrationDashboardView {
  kind: 'administration';
  indicators: Partial<Record<Indicator, number>>;
  pendingActions: { code: PendingAction; count: number }[];
}

export type DashboardView =
  StudentDashboardView | TeacherDashboardView | AdministrationDashboardView;

// ------------------------------------------------------------------ Compteurs du menu

/**
 * Compteurs du menu par rôle (ancien `compteurs`) : `notifications` toujours ; les autres seulement
 * avec une campagne en cours.
 */
export type DashboardCounters = Partial<
  Record<
    | 'notifications'
    | 'subjects'
    | 'applications'
    | 'supervised'
    | 'juries'
    | 'assignments'
    | 'projects'
    | 'defenses',
    number
  >
>;
