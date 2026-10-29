/** Corps de toute réponse HTTP 4xx/5xx d'une API /api/v1/… (voir error.schema.json). */
export interface ApiErrorBody<TDetail = ErrorDetail> {
  /** Code machine stable `<DOMAINE>_<CAUSE>`. Le client s'appuie sur ce champ, jamais sur le message. */
  code: string;
  /** Message en français, affichable à l'utilisateur final. */
  message: string;
  /** Informations complémentaires, dont la forme dépend du code. */
  detail?: TDetail;
}

export type ErrorDetail = ValidationDetail | RequestIdDetail | Record<string, unknown> | null;

/** Règle violée par un champ (detail.fields[].rule). */
export type FieldRule =
  | 'REQUIRED'
  | 'TYPE'
  | 'FORMAT'
  | 'MIN_LENGTH'
  | 'MAX_LENGTH'
  | 'MINIMUM'
  | 'MAXIMUM'
  | 'NOT_ALLOWED';

export interface FieldError {
  /** Chemin du champ, notation pointée : `period.start`, `students[2].id`, `query.page`. */
  path: string;
  rule: FieldRule | (string & {});
  /** Message en français, affichable sous le champ du formulaire. */
  message: string;
}

/** Détail de VALIDATION_FAILED. */
export interface ValidationDetail {
  fields: FieldError[];
  requestId?: string;
}

/** Détail réduit à l'identifiant de requête (INTERNAL_ERROR). */
export interface RequestIdDetail {
  requestId: string;
}

/** Forme imposée aux codes : majuscules, au moins deux segments séparés par « _ ». */
export const ERROR_CODE_PATTERN = /^[A-Z][A-Z0-9]*(_[A-Z0-9]+)+$/;

/**
 * Construit le préfixe des codes propres à un module : `emploi-du-temps` → `EMPLOI_DU_TEMPS_`.
 * Exemple : `moduleErrorCode('stages', 'OFFER_EXPIRED')` → `STAGES_OFFER_EXPIRED`.
 */
export function moduleErrorCode(moduleId: string, cause: string): string {
  const code = `${moduleId.replace(/-/g, '_').toUpperCase()}_${cause}`;
  if (!ERROR_CODE_PATTERN.test(code)) {
    throw new Error(`Code d'erreur invalide : ${code}`);
  }
  return code;
}

/** Vrai si la valeur a la forme d'une erreur de la plateforme (utile côté frontend). */
export function isApiErrorBody(value: unknown): value is ApiErrorBody {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as ApiErrorBody).code === 'string' &&
    typeof (value as ApiErrorBody).message === 'string'
  );
}
