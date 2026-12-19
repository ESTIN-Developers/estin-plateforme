import type { PipeTransform } from '@nestjs/common';
import type { TimeSlotView } from '../campaigns/campaigns.dto.js';
import { RefParamPipe, rules, validateBody, type BodyRules } from '../common/validation.js';
import type { DecisionJury, RoleJury } from '../generated/prisma/client.js';
import { TEACHER_ID_PATTERN } from '../juries/juries.dto.js';
import type { DefenseView, JuryDecision } from '../projects/projects.dto.js';
import {
  ROOM_ID_PATTERN,
  type RoomAvailabilityView,
} from '../rooms-availability/rooms-availability.dto.js';
import type { PersonView, SubjectSummaryView } from '../subjects/subjects.dto.js';

/**
 * Corps, paramètres et réponses des routes des soutenances (contrat : tag `defenses`, schémas
 * DefenseScheduleInput, Defense, DayPlanning, Check, TimeSlot, RoomAvailability). Règles et messages
 * repris de code:apps/api/src/modules/soutenance/dto/soutenance.dto.ts (ProgrammationDto,
 * ModificationDto, PlanningQueryDto, VerificationQueryDto, AnnulationSoutenanceDto, RapportDto) ;
 * salles et enseignants désignés par leurs identifiants du référentiel (`sal-…`, `ens-NNNN`).
 */

// ------------------------------------------------------------------ Corps

/** Créneau, salle et jury (schéma DefenseScheduleInput) ; l'encadrant est le troisième membre. */
export interface DefenseScheduleInput {
  date: string;
  /** Heure de début, locale (« HH:MM ») ; la fin suit la durée des soutenances de la campagne. */
  start: string;
  roomId: string;
  presidentId: string;
  examinerId: string;
  /** Observations (absentes ou vides : aucune). */
  remarks?: string;
}

/** Programmation d'un dossier (`projectId` = identifiant de l'affectation). */
export interface ScheduleInput extends DefenseScheduleInput {
  projectId: number;
}

/** Plus grand identifiant d'une colonne `Int` (PostgreSQL integer). */
const MAX_INT_ID = 2_147_483_647;

export const RESCHEDULE_RULES = {
  date: rules.date('Choisissez la date au format AAAA-MM-JJ.'),
  start: rules.time("Choisissez l'heure de début au format HH:MM."),
  roomId: rules.matches(ROOM_ID_PATTERN, 'Choisissez la salle (identifiant sal-…).'),
  presidentId: rules.matches(
    TEACHER_ID_PATTERN,
    'Choisissez le président du jury (identifiant ens-NNNN).',
  ),
  examinerId: rules.matches(TEACHER_ID_PATTERN, "Choisissez l'examinateur (identifiant ens-NNNN)."),
  remarks: rules.optional(
    rules.string({ max: 500, multiline: true }, 'Les observations font 500 caractères au maximum.'),
  ),
} satisfies BodyRules<DefenseScheduleInput>;

export const SCHEDULE_RULES = {
  projectId: rules.integer({ min: 1, max: MAX_INT_ID }, 'Indiquez le dossier.'),
  ...RESCHEDULE_RULES,
} satisfies BodyRules<ScheduleInput>;

/** Décisions du jury (schéma JuryDecision). */
export const JURY_DECISION_VALUES = ['passed', 'passed-with-corrections', 'deferred'] as const;

/** Décision du contrat → colonne. */
export const DECISION_COLUMN: Record<JuryDecision, DecisionJury> = {
  passed: 'ADMIS',
  'passed-with-corrections': 'ADMIS_AVEC_CORRECTIONS',
  deferred: 'AJOURNE',
};

/** Décision dans le journal (ancien `decision.replace(/_/g, ' ').toLowerCase()`). */
export const DECISION_LABELS: Record<DecisionJury, string> = {
  ADMIS: 'admis',
  ADMIS_AVEC_CORRECTIONS: 'admis avec corrections',
  AJOURNE: 'ajourné',
};

/** Rôle dans le jury au milieu d'une phrase (ancien LIBELLE_ROLE). */
export const ROLE_LABELS: Record<RoleJury, string> = {
  PRESIDENT: 'président',
  EXAMINATEUR: 'examinateur',
  ENCADRANT: 'encadrant',
};

/** Rapport de soutenance (champs texte du multipart). */
export interface ReportInput {
  decision: JuryDecision;
  /** Note sur 20, deux décimales au plus ; absente : aucune note. */
  grade?: number;
}

const REPORT_RULES = {
  decision: rules.oneOf(
    JURY_DECISION_VALUES,
    'Choisissez la décision du jury : passed, passed-with-corrections ou deferred.',
  ),
  grade: rules.optional(
    rules.decimal(
      { min: 0, max: 20, places: 2 },
      'Saisissez une note entre 0 et 20, par exemple 16,5.',
    ),
  ),
} satisfies BodyRules<ReportInput>;

/**
 * Champs texte du rapport (ancien RapportDto) : décision, note facultative (« 16,5 » accepté, un
 * champ vide vaut une note absente, comme l'ancien `Transform`) ; tout autre champ est refusé (422).
 */
export class ReportBodyPipe implements PipeTransform<unknown, ReportInput> {
  transform(value: unknown): ReportInput {
    const body: Record<string, unknown> =
      typeof value === 'object' && value !== null ? { ...(value as Record<string, unknown>) } : {};
    if (typeof body['grade'] === 'string' && body['grade'].trim() === '') delete body['grade'];
    return validateBody(REPORT_RULES, body);
  }
}

// ------------------------------------------------------------------ Paramètres

const REF_MESSAGE = 'La cote de la soutenance fait 20 caractères au maximum.';

/** Cote d'une soutenance dans un chemin (`DefenseRef` du contrat : 20 caractères au plus). */
export const defenseRefPipe = () =>
  new RefParamPipe('ref', 20, REF_MESSAGE, "Cette soutenance n'existe pas.");

export interface PlanningQuery {
  date?: string;
}

export const PLANNING_QUERY_RULES = {
  date: rules.optional(rules.date('Saisissez la date au format AAAA-MM-JJ.')),
} satisfies BodyRules<PlanningQuery>;

export interface VerificationQuery {
  /** Soutenance déplacée, ignorée dans les conflits (elle doit être celle du dossier vérifié). */
  excludeRef?: string;
}

export const VERIFICATION_QUERY_RULES = {
  excludeRef: rules.optional(rules.string({ max: 20 }, REF_MESSAGE)),
} satisfies BodyRules<VerificationQuery>;

// ------------------------------------------------------------------ Réponses

/** Soutenance au format du contrat (schéma Defense), avec l'étudiant et le sujet. */
export interface DefenseDetailView extends DefenseView {
  student: PersonView;
  subject: SubjectSummaryView;
}

/** Planning d'un jour (schéma DayPlanning). */
export interface DayPlanningView {
  date: string | null;
  defenses: DefenseDetailView[];
}

/** Vérifications d'une programmation, dans cet ordre (anciennes clés dossier, creneau, salle, jury, membres, etudiant). */
export type ScheduleCheckCode =
  'PROJECT' | 'TIME_SLOT' | 'ROOM' | 'JURY' | 'JURY_MEMBERS' | 'STUDENT';

/** Champ du formulaire concerné par une vérification en échec. */
export type ScheduleField = 'date' | 'start' | 'roomId' | 'presidentId' | 'examinerId';

/** Vérification (schéma Check) ; `detail` seulement pour une vérification en échec. */
export interface ScheduleCheckView {
  code: ScheduleCheckCode;
  ok: boolean;
  message: string;
  detail?: {
    field?: ScheduleField;
    /** Soutenance en conflit (salle, membre du jury) ou déjà programmée pour l'étudiant. */
    defenseRef?: string;
    teacherId?: string;
  };
}

/** Résultat de `defenses/verification`. */
export interface VerificationView {
  ok: boolean;
  checks: ScheduleCheckView[];
  start: string;
  end: string;
}

/** Résultat de `defenses/availability`. */
export interface AvailabilityView {
  slots: TimeSlotView[];
  rooms: RoomAvailabilityView[];
  jurors: PersonView[];
  planning: DayPlanningView;
}
