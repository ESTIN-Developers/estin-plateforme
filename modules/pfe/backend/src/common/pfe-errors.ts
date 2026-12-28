import { moduleErrorCode } from '@estin/shell-errors';

/**
 * Codes d'erreur propres au module, préfixés `PFE_` (format commun de P3).
 * À lever avec `ApiException` de `@estin/shell-nest` :
 * `throw new ApiException(409, PFE_ERRORS.SCHEDULE_CONFLICT, 'La salle est déjà occupée sur ce créneau.')`.
 * Les cas génériques (404, 422 de validation, 409 de doublon) utilisent le catalogue de P3
 * (`ApiException.fromCatalogue(ErrorCode.RESOURCE_NOT_FOUND)`).
 */
export const PFE_ERRORS = {
  /** Action hors des dates de la campagne (candidatures, dépôts…). */
  CAMPAIGN_CLOSED: moduleErrorCode('pfe', 'CAMPAIGN_CLOSED'),
  /** Sujet dans un état qui n'autorise plus la modification. */
  SUBJECT_NOT_EDITABLE: moduleErrorCode('pfe', 'SUBJECT_NOT_EDITABLE'),
  /** Nombre maximal de sujets proposés atteint pour l'enseignant (422). */
  SUBJECT_LIMIT_REACHED: moduleErrorCode('pfe', 'SUBJECT_LIMIT_REACHED'),
  /** Nombre maximal de candidatures atteint pour l'étudiant. */
  APPLICATION_LIMIT_REACHED: moduleErrorCode('pfe', 'APPLICATION_LIMIT_REACHED'),
  /** L'étudiant a déjà un sujet affecté. */
  ALREADY_ASSIGNED: moduleErrorCode('pfe', 'ALREADY_ASSIGNED'),
  /** Soutenances qui se chevauchent : même salle ou même membre de jury. */
  SCHEDULE_CONFLICT: moduleErrorCode('pfe', 'SCHEDULE_CONFLICT'),
  /** Type de pièce inconnu ou non accepté. */
  DOCUMENT_TYPE_INVALID: moduleErrorCode('pfe', 'DOCUMENT_TYPE_INVALID'),
  /** Ressource hors de la portée de l'acteur (autre département, autre dossier…). */
  NOT_IN_SCOPE: moduleErrorCode('pfe', 'NOT_IN_SCOPE'),
} as const;

export type PfeErrorCode = (typeof PFE_ERRORS)[keyof typeof PFE_ERRORS];
