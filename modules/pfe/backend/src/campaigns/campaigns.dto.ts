import type { PipeTransform } from '@nestjs/common';
import { parseIdParam, rules, validationFailed, type BodyRules } from '../common/validation.js';

/**
 * Corps et réponses des routes des campagnes (contrat : schémas Campaign, CampaignInput,
 * DefenseSlotInput, DefenseSlot, TimeSlot, DefenseDay). Règles et messages repris des anciens DTO :
 * code:apps/api/src/modules/campagne/dto/campagne.dto.ts (ModifierCampagneDto) et
 * code:apps/api/src/modules/soutenance/dto/soutenance.dto.ts (PlageDto).
 */

// ------------------------------------------------------------------ Campagne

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

export type CampaignPhase =
  'proposals' | 'review' | 'applications' | 'assignment' | 'defenses' | 'closed';

export interface CampaignView extends CampaignInput {
  id: number;
  /** Année des soutenances : 2027 pour la campagne 2026-2027. */
  year: number;
  status: 'open' | 'closed';
  currentPhase: CampaignPhase;
}

const between = (min: number, max: number) => `Saisissez un nombre entre ${min} et ${max}.`;
const sizeMessages = {
  min: 'Saisissez une taille entre 1 et 50 Mo.',
  max: 'Saisissez une taille entre 1 et 50 Mo.',
};

export const CAMPAIGN_INPUT_RULES = {
  proposalsDeadline: rules.date('Saisissez la date de fin des propositions au format AAAA-MM-JJ.'),
  subjectsPublication: rules.date(
    'Saisissez la date de publication des sujets au format AAAA-MM-JJ.',
  ),
  applicationsOpening: rules.date(
    "Saisissez la date d'ouverture des candidatures au format AAAA-MM-JJ.",
  ),
  applicationsClosing: rules.date(
    'Saisissez la date de clôture des candidatures au format AAAA-MM-JJ.',
  ),
  maxApplicationsPerStudent: rules.integer({ min: 1, max: 5 }, between(1, 5)),
  minSubjectsPerTeacher: rules.integer({ min: 1, max: 5 }, between(1, 5)),
  maxSubjectsPerTeacher: rules.integer({ min: 1, max: 10 }, between(1, 10)),
  maxStudentsPerSubject: rules.integer({ min: 1, max: 4 }, between(1, 4)),
  defenseDurationMinutes: rules.integer({ min: 30, max: 180 }, 'Saisissez une durée en minutes.', {
    min: 'Une soutenance dure au moins 30 minutes.',
    max: 'Une soutenance dure au plus 180 minutes.',
  }),
  maxThesisSizeMb: rules.integer({ min: 1, max: 50 }, 'Saisissez une taille en Mo.', sizeMessages),
  maxDocumentSizeMb: rules.integer(
    { min: 1, max: 50 },
    'Saisissez une taille en Mo.',
    sizeMessages,
  ),
  documentReplacementAllowed: rules.boolean('Indiquez si le remplacement des pièces est autorisé.'),
} satisfies BodyRules<CampaignInput>;

/** `current` (campagne en cours) ou l'identifiant d'une campagne. */
export type CampaignRef = 'current' | number;

/** Paramètre `campaignId` du contrat : `current` ou un entier ≥ 1 ; 422 sur `path.campaignId` sinon. */
export class CampaignIdPipe implements PipeTransform<string, CampaignRef> {
  transform(value: string): CampaignRef {
    if (value === 'current') return value;
    const id = parseIdParam(value);
    if (id === undefined) {
      throw validationFailed([
        {
          path: 'path.campaignId',
          rule: 'FORMAT',
          message: 'Indiquez « current » ou l’identifiant de la campagne.',
        },
      ]);
    }
    return id;
  }
}

// ------------------------------------------------------------------ Plages de soutenance

export interface DefenseSlotInput {
  /** Jour « AAAA-MM-JJ ». */
  date: string;
  /** Heure locale de début « HH:MM ». */
  start: string;
  /** Heure locale de fin « HH:MM ». */
  end: string;
}

export const DEFENSE_SLOT_INPUT_RULES = {
  date: rules.date('Saisissez la date au format AAAA-MM-JJ.'),
  start: rules.time("Saisissez l'heure de début au format HH:MM."),
  end: rules.time("Saisissez l'heure de fin au format HH:MM."),
} satisfies BodyRules<DefenseSlotInput>;

export interface DefenseSlotView extends DefenseSlotInput {
  id: number;
  /** Soutenances programmées qui chevauchent la plage. */
  defenseCount: number;
}

/** Créneau de départ possible dans une plage (durée réglementaire de la campagne). */
export interface TimeSlotView {
  start: string;
  end: string;
  /** Au moins une salle ouverte aux soutenances est libre sur ce créneau. */
  free: boolean;
}

export interface DefenseDayView {
  date: string;
  slots: DefenseSlotView[];
  freeTimeSlots: TimeSlotView[];
}
