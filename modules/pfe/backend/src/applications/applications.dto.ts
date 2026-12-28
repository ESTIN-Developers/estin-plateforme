import { IdParamPipe, rules, type BodyRules } from '../common/validation.js';
import type { PersonView, SubjectSummaryView } from '../subjects/subjects.dto.js';

/**
 * Corps, paramètres et réponses des routes des candidatures (contrat : tag `applications`, schémas
 * Application, ApplicationStatus). Règles et messages repris des anciens DTO :
 * code:apps/api/src/modules/candidature/dto/candidature.dto.ts (PostulerDto, RecuesQueryDto,
 * RefusCandidatureDto).
 */

// ------------------------------------------------------------------ Réponses

export const APPLICATION_STATUSES = ['pending', 'accepted', 'rejected', 'withdrawn'] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export interface ApplicationView {
  id: number;
  status: ApplicationStatus;
  subject: SubjectSummaryView;
  /** Nom lu dans le référentiel (l'étudiant lui-même : sa fiche) ; `null` si inconnu ou injoignable. */
  student: PersonView;
  message: string | null;
  /** Motif d'un refus ou d'un retrait (automatique ou par l'étudiant), lisible par l'étudiant. */
  rejectionReason: string | null;
  createdAt: string;
}

// ------------------------------------------------------------------ Corps

export interface ApplicationInput {
  subjectRef: string;
  message?: string;
  conditionsAccepted?: boolean;
}

/** Cote d'un sujet (`SubjectRef` du contrat : 30 caractères au plus). */
const SUBJECT_REF_MAX = 'La cote du sujet fait 30 caractères au maximum.';

export const APPLICATION_INPUT_RULES = {
  subjectRef: rules.string({ min: 1, max: 30 }, 'Indiquez le sujet.', { max: SUBJECT_REF_MAX }),
  message: rules.optional(
    rules.string({ max: 800, multiline: true }, 'Le message est un texte.', {
      max: 'Le message doit faire 800 caractères au maximum.',
    }),
  ),
  conditionsAccepted: rules.optional(
    rules.boolean('Indiquez si vous acceptez les conditions particulières du sujet.'),
  ),
} satisfies BodyRules<ApplicationInput>;

export interface ApplicationRejectionInput {
  reason?: string;
}

export const APPLICATION_REJECTION_RULES = {
  reason: rules.optional(
    rules.string({ max: 500, multiline: true }, 'Le motif est un texte.', {
      max: 'Le motif fait 500 caractères au maximum.',
    }),
  ),
} satisfies BodyRules<ApplicationRejectionInput>;

// ------------------------------------------------------------------ Paramètres

export interface ReceivedQuery {
  /** Un seul sujet de l'enseignant ; sinon, tous ses sujets publiés de la campagne en cours. */
  subjectRef?: string;
  /** Sinon : toutes, sauf les candidatures retirées. */
  status?: ApplicationStatus;
}

export const RECEIVED_QUERY_RULES = {
  subjectRef: rules.optional(rules.string({ max: 30 }, SUBJECT_REF_MAX)),
  status: rules.optional(
    rules.oneOf(APPLICATION_STATUSES, `Statut possible : ${APPLICATION_STATUSES.join(', ')}.`),
  ),
} satisfies BodyRules<ReceivedQuery>;

/** Identifiant d'une candidature dans un chemin (`ApplicationId` du contrat : entier ≥ 1). */
export const applicationIdPipe = () =>
  new IdParamPipe('applicationId', "L'identifiant de la candidature est un entier positif.");
