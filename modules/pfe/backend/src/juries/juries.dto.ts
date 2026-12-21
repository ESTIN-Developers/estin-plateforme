import { PatternParamPipe, rules, type BodyRules } from '../common/validation.js';
import type { PersonView } from '../subjects/subjects.dto.js';

/**
 * Corps, paramètres et réponses des routes des jurys (contrat : tag `juries`, schéma
 * JuryEligibility). Éligibilité reprise de l'ancien `Enseignant.jureAutorise`
 * (code:apps/api/src/modules/compte/dto/compte.dto.ts) ; « mes jurys » renvoie des soutenances
 * (schéma Defense, defenses.dto.ts).
 */

/** Décision de la scolarité pour un enseignant ; sans ligne, il est éligible. */
export interface JuryEligibilityView {
  teacherId: string;
  /** L'enseignant, avec ses noms lus dans le référentiel (`null` si P2 est injoignable). */
  teacher: PersonView;
  allowed: boolean;
}

export interface JuryEligibilityInput {
  allowed: boolean;
}

export const JURY_ELIGIBILITY_RULES = {
  allowed: rules.boolean("Indiquez si l'enseignant peut siéger aux jurys (true ou false)."),
} satisfies BodyRules<JuryEligibilityInput>;

/** `TeacherId` du contrat : `ens-` et quatre chiffres. */
export const TEACHER_ID_PATTERN = /^ens-\d{4}$/;

/** Identifiant d'un enseignant dans un chemin (`TeacherIdPath` du contrat). */
export const teacherIdPipe = () =>
  new PatternParamPipe(
    'teacherId',
    TEACHER_ID_PATTERN,
    "L'identifiant de l'enseignant est de la forme ens-NNNN.",
  );
