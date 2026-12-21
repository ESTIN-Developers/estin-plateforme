import { RefParamPipe, rules, type BodyRules } from '../common/validation.js';
import type { Person } from '../referentiel/referentiel.client.js';

/**
 * Corps, paramètres et réponses des routes des sujets (contrat : schémas SubjectInput, SubjectSummary,
 * Subject, SubjectPage, Check, Eligibility). Règles et messages repris des anciens DTO :
 * code:apps/api/src/modules/sujet/dto/sujet.dto.ts (SujetDto, CatalogueQueryDto, SujetsAdminQueryDto,
 * DemandeModificationsDto, RefusDto) et code:apps/api/src/common/dto/page-query.dto.ts.
 */

// ------------------------------------------------------------------ Réponses

export type SubjectStatus =
  'draft' | 'submitted' | 'in-review' | 'changes-requested' | 'validated' | 'rejected' | 'closed';

/** Personne résolue via le référentiel ; noms `null` si inconnue ou référentiel injoignable. */
export interface PersonView {
  id: string;
  firstName: string | null;
  lastName: string | null;
}

/** Personne du contrat : l'identifiant toujours, les noms s'ils sont connus du référentiel. */
export function personView(id: string, person: Person | null | undefined): PersonView {
  return { id, firstName: person?.firstName ?? null, lastName: person?.lastName ?? null };
}

export interface SubjectSummaryView {
  ref: string;
  /** Texte vide en base ↔ `null` ici (champ non renseigné d'un brouillon). */
  title: string | null;
  domain: string | null;
  status: SubjectStatus;
  supervisor: PersonView;
  capacity: number;
  /** Places non encore attribuées (capacité moins affectations). */
  placesLeft: number;
  /** Candidatures reçues, hors candidatures retirées. */
  applicationCount: number;
  updatedAt: string;
}

export interface SubjectView extends SubjectSummaryView {
  description: string | null;
  problemStatement: string | null;
  expectedResults: string[];
  technologies: string[];
  skills: string | null;
  conditions: string | null;
  changeRequest: { remark: string; dueDate: string } | null;
  rejectionReason: string | null;
}

export interface Pagination {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

export interface SubjectPage {
  data: SubjectSummaryView[];
  pagination: Pagination;
}

/** Contrôle automatique avant décision (schéma Check). */
export interface CheckView {
  code: 'SUPERVISOR_DOMAIN' | 'TEACHER_QUOTA' | 'SIMILAR_TITLES';
  ok: boolean;
  message: string;
  detail: Record<string, unknown>;
}

export interface EligibilityView {
  eligible: boolean;
  /** Raisons du refus, en français (vide si l'étudiant peut candidater). */
  reasons: string[];
}

// ------------------------------------------------------------------ Corps

/**
 * Brouillon ou modification : chaque champ est facultatif (absent : inchangé) ; `null` ou texte vide
 * vide le champ. La complétude est vérifiée à la soumission (`submit: true` ou POST …/submission).
 */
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

/**
 * Texte facultatif, `null` accepté, borné en longueur ; `multiline` : sur plusieurs lignes (sauts
 * de ligne et tabulations admis), sinon sur une ligne. Caractères de contrôle refusés (LOG-2).
 */
const optionalText = (max: number, message: string, maxMessage: string, multiline = false) =>
  rules.optional(rules.nullable(rules.string({ max, multiline }, message, { max: maxMessage })));

/** Plus grand entier d'une colonne `Int` ; la capacité réelle est bornée par la campagne (service). */
const MAX_INT = 2_147_483_647;

export const SUBJECT_INPUT_RULES = {
  title: optionalText(
    120,
    'Saisissez le titre du sujet.',
    'Le titre fait 120 caractères au maximum.',
  ),
  domain: optionalText(80, 'Choisissez le domaine.', 'Le domaine fait 80 caractères au maximum.'),
  description: optionalText(
    4000,
    'Saisissez la description.',
    'La description fait 4 000 caractères au maximum.',
    true,
  ),
  problemStatement: optionalText(
    2000,
    'Saisissez la problématique.',
    'La problématique fait 2 000 caractères au maximum.',
    true,
  ),
  expectedResults: rules.optional(
    rules.nullable(
      rules.stringList(
        { maxItems: 10, maxLength: 300 },
        {
          type: 'Saisissez un résultat attendu par ligne.',
          maxItems: 'Dix résultats attendus au maximum.',
          itemType: 'Chaque résultat attendu est un texte.',
          itemMaxLength: 'Chaque résultat attendu fait 300 caractères au maximum.',
        },
      ),
    ),
  ),
  technologies: rules.optional(
    rules.nullable(
      rules.stringList(
        { maxItems: 15, maxLength: 40 },
        {
          type: 'Séparez les technologies par des virgules.',
          maxItems: 'Quinze technologies au maximum.',
          itemType: 'Chaque technologie est un texte.',
          itemMaxLength: 'Chaque technologie fait 40 caractères au maximum.',
        },
      ),
    ),
  ),
  skills: optionalText(
    1000,
    'Saisissez les compétences souhaitées.',
    'Les compétences font 1 000 caractères au maximum.',
    true,
  ),
  conditions: optionalText(
    1000,
    'Saisissez les conditions particulières.',
    'Les conditions font 1 000 caractères au maximum.',
    true,
  ),
  capacity: rules.optional(
    rules.integer({ min: 1, max: MAX_INT }, "Choisissez le nombre d'étudiants."),
  ),
  submit: rules.optional(rules.boolean('Indiquez si le sujet est transmis à la scolarité.')),
} satisfies BodyRules<SubjectInput>;

export interface ChangeRequestInput {
  remark: string;
  /** Date limite de resoumission « AAAA-MM-JJ ». */
  dueDate: string;
}

export const CHANGE_REQUEST_RULES = {
  remark: rules.string(
    { min: 10, max: 2000, multiline: true },
    "Écrivez ce que l'enseignant doit modifier.",
    {
      min: 'La remarque fait au moins 10 caractères.',
      max: 'La remarque fait 2 000 caractères au maximum.',
    },
  ),
  dueDate: rules.date('Saisissez la date limite de resoumission.'),
} satisfies BodyRules<ChangeRequestInput>;

export interface RejectionInput {
  reason: string;
}

export const REJECTION_RULES = {
  reason: rules.string({ min: 10, max: 2000, multiline: true }, 'Écrivez le motif du refus.', {
    min: 'Le motif fait au moins 10 caractères.',
    max: 'Le motif fait 2 000 caractères au maximum.',
  }),
} satisfies BodyRules<RejectionInput>;

// ------------------------------------------------------------------ Paramètres

/** Cote d'un sujet dans un chemin (`SubjectRef` du contrat : 30 caractères au plus). */
export const subjectRefPipe = () =>
  new RefParamPipe(
    'ref',
    30,
    'La cote du sujet fait 30 caractères au maximum.',
    "Ce sujet n'existe pas.",
  );

const pageRules = {
  page: rules.optional(rules.integer({ min: 1, max: 100_000 }, 'La page commence à 1.'), 1),
  pageSize: rules.optional(
    rules.integer({ min: 1, max: 100 }, 'Le nombre de sujets par page va de 1 à 100.'),
    25,
  ),
};

export const REVIEW_TABS = ['to-review', 'changes-requested', 'validated', 'rejected'] as const;
export type ReviewTab = (typeof REVIEW_TABS)[number];

export interface ReviewQuery {
  tab: ReviewTab;
  page: number;
  pageSize: number;
}

export const REVIEW_QUERY_RULES = {
  tab: rules.optional(rules.oneOf(REVIEW_TABS, "Cet onglet n'existe pas."), 'to-review'),
  ...pageRules,
} satisfies BodyRules<ReviewQuery>;

export interface CatalogQuery {
  /** Recherche dans le titre, le domaine, les technologies et le nom de l'encadrant. */
  q?: string;
  domain?: string;
  /** `open` : seulement les sujets qui ont encore des places. */
  availability?: 'open';
  page: number;
  pageSize: number;
}

export const CATALOG_QUERY_RULES = {
  q: rules.optional(rules.string({ max: 100 }, 'La recherche fait 100 caractères au maximum.')),
  domain: rules.optional(rules.string({ max: 80 }, 'Le domaine fait 80 caractères au maximum.')),
  availability: rules.optional(rules.oneOf(['open'] as const, 'Disponibilité possible : open.')),
  ...pageRules,
} satisfies BodyRules<CatalogQuery>;
