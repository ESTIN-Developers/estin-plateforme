import type { FieldError } from '@estin/shell-errors';
import { BodyReader } from '../common/body.js';
import { lengthOf } from '../subjects/subject-rules.js';

export const APPLICATION_STATUSES = ['pending', 'accepted', 'rejected', 'withdrawn'] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

/** Refus décidé par le système : l'étudiant est affecté ailleurs, ou le sujet est complet. */
export type AutoReason = 'student_assigned' | 'subject_full';

const MOTIVATION = { min: 30, max: 2000 };
const REASON_MAX = 2000;
/** Plus haute limite que la scolarité peut fixer. */
const MAX_LIMIT = 20;

export interface ApplicationSettings {
  /** Candidatures en attente permises par étudiant ; `null` : sans limite. */
  maxApplications: number | null;
}

/** Motif saisi par une personne ; un `min` au-delà de 0 le rend obligatoire. */
export function reasonErrors(reason: string, min = 0): FieldError[] {
  const length = lengthOf(reason);
  if (length === 0 && min > 0) {
    return [{ path: 'reason', rule: 'REQUIRED', message: 'Indiquez un motif.' }];
  }
  if (length < min) {
    const message = `Le motif doit contenir au moins ${min} caractères.`;
    return [{ path: 'reason', rule: 'MIN_LENGTH', message }];
  }
  if (length > REASON_MAX) {
    const message = `${REASON_MAX} caractères au maximum.`;
    return [{ path: 'reason', rule: 'MAX_LENGTH', message }];
  }
  return [];
}

export function readApplication(body: unknown): { subjectId: string; motivation: string } {
  const reader = new BodyReader(body, ['subjectId', 'motivation']);
  const subjectId = reader.text('subjectId');
  const motivation = reader.text('motivation');
  if (subjectId === '') {
    reader.errors.push({ path: 'subjectId', rule: 'REQUIRED', message: 'Choisissez un sujet.' });
  }
  const length = lengthOf(motivation);
  if (length < MOTIVATION.min) {
    reader.errors.push({
      path: 'motivation',
      rule: length === 0 ? 'REQUIRED' : 'MIN_LENGTH',
      message: `Expliquez votre motivation en au moins ${MOTIVATION.min} caractères.`,
    });
  } else if (length > MOTIVATION.max) {
    reader.errors.push({
      path: 'motivation',
      rule: 'MAX_LENGTH',
      message: `${MOTIVATION.max} caractères au maximum.`,
    });
  }
  reader.done();
  return { subjectId, motivation };
}

/** Le motif d'un refus par l'enseignant est facultatif. */
export function readRejection(body: unknown): { reason: string | null } {
  const reader = new BodyReader(body, ['reason']);
  const reason = reader.text('reason');
  reader.errors.push(...reasonErrors(reason));
  reader.done();
  return { reason: reason || null };
}

export function readSettings(body: unknown): ApplicationSettings {
  const reader = new BodyReader(body, ['maxApplications']);
  // NaN, qu'un corps JSON ne peut pas porter, désigne ici `null`.
  const value = reader.integer('maxApplications', Number.NaN);
  if (typeof body === 'object' && body !== null && !('maxApplications' in body)) {
    reader.errors.push({
      path: 'maxApplications',
      rule: 'REQUIRED',
      message: 'Indiquez la limite, ou « null » pour la retirer.',
    });
  } else if (value < 1 || value > MAX_LIMIT) {
    reader.errors.push({
      path: 'maxApplications',
      rule: value < 1 ? 'MINIMUM' : 'MAXIMUM',
      message: `La limite va de 1 à ${MAX_LIMIT} candidatures.`,
    });
  }
  reader.done();
  return { maxApplications: Number.isNaN(value) ? null : value };
}
