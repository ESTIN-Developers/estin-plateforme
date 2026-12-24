import { IdParamPipe, rules, type BodyRules } from '../common/validation.js';
import type { Pagination, PersonView } from '../subjects/subjects.dto.js';

/**
 * Paramètres, corps et réponses des routes des affectations (contrat : tag `assignments`, schémas
 * Assignment, AssignmentRow, Check, ReasonInput). Règles et messages repris des anciens DTO :
 * code:apps/api/src/modules/candidature/dto/candidature.dto.ts (EtatQueryDto, ExportQueryDto,
 * AnnulationDto) et code:apps/api/src/common/dto/page-query.dto.ts. Les anciens filtres
 * `specialite`/`groupe` deviennent `promotionId` ; `enseignant` (entier) devient `teacherId` (`ens-…`).
 */

// ------------------------------------------------------------------ Réponses

/** Affectation d'un étudiant à un sujet ; elle porte le dossier du PFE (`projectId` = son identifiant). */
export interface AssignmentView {
  id: number;
  studentId: string;
  subjectRef: string;
  projectId: number;
  createdAt: string;
}

/** Affectation au format du contrat (schéma Assignment). */
export function toAssignmentView(assignment: {
  id: number;
  studentId: string;
  affecteLe: Date;
  sujet: { ref: string };
}): AssignmentView {
  return {
    id: assignment.id,
    studentId: assignment.studentId,
    subjectRef: assignment.sujet.ref,
    projectId: assignment.id,
    createdAt: assignment.affecteLe.toISOString(),
  };
}

export const ASSIGNMENT_STATES = ['assigned', 'pending', 'unassigned'] as const;
export type AssignmentState = (typeof ASSIGNMENT_STATES)[number];

/**
 * Pourquoi une affectation ne peut plus être annulée (l'annulation répondrait 409), dans l'ordre
 * de ses vérifications : soutenance programmée (à annuler d'abord) ou tenue (rapport déposé), puis
 * pièces déposées. Règle unique : `cancellationBlocker` (cancellation.ts).
 */
export type CancellationBlocker = 'defense-scheduled' | 'defense-held' | 'documents';

export interface AssignmentRowView {
  student: PersonView;
  promotionId: string | null;
  /** Affecté ; sinon, au moins une candidature en attente ; sinon, non affecté. */
  state: AssignmentState;
  assignment: AssignmentView | null;
  supervisor: PersonView | null;
  pendingApplications: number;
  /** `null` : annulable, ou sans affectation. */
  cancellationBlocker: CancellationBlocker | null;
}

export interface AssignmentPage {
  data: AssignmentRowView[];
  pagination: Pagination;
}

export type AssignmentCheckCode =
  | 'CAPACITY'
  | 'SUBJECT_STATUS'
  | 'ACCEPTED_WITHOUT_ASSIGNMENT'
  | 'PENDING_AFTER_ASSIGNMENT'
  | 'SUBJECTS_WITHOUT_APPLICATION'
  | 'SUBJECTS_WITHOUT_ASSIGNMENT';

/** Contrôle de la campagne (schéma Check). */
export interface AssignmentCheckView {
  code: AssignmentCheckCode;
  ok: boolean;
  message: string;
  detail: Record<string, unknown>;
}

/** Fichier exporté : contenu, type et nom proposé au téléchargement. */
export interface ExportFile {
  fileName: string;
  contentType: string;
  content: Buffer;
}

// ------------------------------------------------------------------ Paramètres

/** Filtres de l'état (écran et export). */
export interface AssignmentFilter {
  /** Nom ou prénom (sans tenir compte des accents ni des majuscules), matricule, identifiant. */
  q?: string;
  promotionId?: string;
  /** Encadrant (`ens-…`) : les étudiants affectés à l'un de ses sujets. */
  teacherId?: string;
  state: 'all' | AssignmentState;
}

export interface AssignmentQuery extends AssignmentFilter {
  page: number;
  pageSize: number;
}

export const EXPORT_FORMATS = ['pdf', 'xlsx'] as const;

export interface ExportQuery extends AssignmentFilter {
  format: (typeof EXPORT_FORMATS)[number];
}

const filterRules = {
  q: rules.optional(rules.string({ max: 100 }, 'La recherche fait 100 caractères au maximum.')),
  promotionId: rules.optional(
    rules.string({ max: 40 }, 'La promotion fait 40 caractères au maximum.'),
  ),
  teacherId: rules.optional(
    rules.matches(/^ens-[0-9]{4}$/, "L'encadrant est désigné par son identifiant (ens-0000)."),
  ),
  state: rules.optional(
    rules.oneOf(
      ['all', ...ASSIGNMENT_STATES] as const,
      'État possible : all, assigned, pending, unassigned.',
    ),
    'all',
  ),
};

export const ASSIGNMENT_QUERY_RULES = {
  ...filterRules,
  page: rules.optional(rules.integer({ min: 1, max: 100_000 }, 'La page va de 1 à 100 000.'), 1),
  pageSize: rules.optional(
    rules.integer({ min: 1, max: 100 }, "Le nombre d'étudiants par page va de 1 à 100."),
    25,
  ),
} satisfies BodyRules<AssignmentQuery>;

export const EXPORT_QUERY_RULES = {
  ...filterRules,
  format: rules.oneOf(EXPORT_FORMATS, 'Choisissez le format PDF ou Excel.'),
} satisfies BodyRules<ExportQuery>;

// ------------------------------------------------------------------ Corps

export interface CancellationInput {
  reason: string;
}

export const CANCELLATION_RULES = {
  reason: rules.string({ min: 5, max: 500, multiline: true }, "Écrivez le motif de l'annulation.", {
    min: 'Le motif fait au moins 5 caractères.',
    max: 'Le motif fait 500 caractères au maximum.',
  }),
} satisfies BodyRules<CancellationInput>;

/** Identifiant d'une affectation dans un chemin (`AssignmentId` du contrat : entier ≥ 1). */
export const assignmentIdPipe = () =>
  new IdParamPipe('assignmentId', "L'identifiant de l'affectation est un entier positif.");
