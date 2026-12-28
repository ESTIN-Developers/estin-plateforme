import type { Lookup, Student } from '../referentiel/referentiel.client.js';

/**
 * Niveau des étudiants concernés par le PFE (dernière année du cycle supérieur) : seuls ses inscrits
 * de l'année en cours candidatent (R46) et figurent d'office à l'état des affectations (R33).
 */
export const PFE_LEVEL = '3CS';

/**
 * Inscription d'un étudiant au PFE (R46), lue dans le référentiel (P2) : de dernière année (avec sa
 * fiche, pour la promotion), pas de dernière année, ou référentiel injoignable (rien n'est vérifié).
 */
export type PfeEnrolment =
  | { status: 'final-year'; student: Student }
  | { status: 'not-final-year' }
  | { status: 'unreachable' };

/** Raison donnée à l'étudiant (éligibilité, 403 à la candidature). */
export const NOT_FINAL_YEAR =
  'Réservé aux étudiants de dernière année (3CS) inscrits cette année universitaire.';

/** Raison donnée à l'étudiant quand le référentiel ne répond pas (éligibilité, 503 à la candidature). */
export const ENROLMENT_UNVERIFIED =
  'Le référentiel ne répond pas : votre inscription en dernière année (3CS) ne peut pas être vérifiée. Réessayez plus tard.';

/**
 * Règle R46, même population que l'état des affectations (R33) : étudiant du référentiel de niveau
 * PFE_LEVEL, inscrit (`enrolled`), de l'année universitaire en cours. Fiche ou année en cours
 * injoignable → `unreachable` ; étudiant inconnu de P2, ou aucune année en cours → `not-final-year`.
 */
export function pfeEnrolment(student: Lookup<Student>, currentYear: Lookup<string>): PfeEnrolment {
  if (student.status === 'unreachable' || currentYear.status === 'unreachable') {
    return { status: 'unreachable' };
  }
  if (student.status === 'unknown' || currentYear.status === 'unknown') {
    return { status: 'not-final-year' };
  }
  const { value } = student;
  return value.level === PFE_LEVEL &&
    value.status === 'enrolled' &&
    value.academicYearId === currentYear.value
    ? { status: 'final-year', student: value }
    : { status: 'not-final-year' };
}
