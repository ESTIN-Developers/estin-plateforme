import type {
  ApplicationStatus,
  CampaignPhase,
  DefenseStatus,
  DocumentType,
  JuryDecision,
  JuryRole,
  Person,
  SubjectStatus,
  SubjectSummary,
} from './api';

/** Libellés et formats d'affichage des pages du module (français, fuseau de l'établissement). */

const TIME_ZONE = 'Africa/Algiers';

const DATE = new Intl.DateTimeFormat('fr-FR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: TIME_ZONE,
});
const TIME = new Intl.DateTimeFormat('fr-FR', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: TIME_ZONE,
});
const ISO_DAY = new Intl.DateTimeFormat('en-CA', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: TIME_ZONE,
});
const DECIMAL = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const INTEGER = new Intl.NumberFormat('fr-FR');
const DECIMAL_GRADE = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });

export const EMPTY = '—';

/** Jour `AAAA-MM-JJ` ou instant ISO → `jj/mm/aaaa` (instant : jour à l'heure de l'établissement). */
export function formatDate(value: string | null | undefined): string {
  if (!value) return EMPTY;
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (day) return `${day[3]}/${day[2]}/${day[1]}`;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : DATE.format(date);
}

/** Instant ISO → `HH:MM` à l'heure de l'établissement. */
export function formatTime(value: string): string {
  return TIME.format(new Date(value));
}

/** Instant ISO → jour `AAAA-MM-JJ` à l'heure de l'établissement (valeur d'un champ de date). */
export function isoDay(value: string): string {
  const parts = Object.fromEntries(
    ISO_DAY.formatToParts(new Date(value)).map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/** Instant ISO → `jj/mm/aaaa à HH:MM`. */
export function formatDateTime(value: string | null | undefined): string {
  return value ? `${formatDate(value)} à ${formatTime(value)}` : EMPTY;
}

/** Note sur 20 : « 15,5 sur 20 ». */
export function formatGrade(grade: number): string {
  return `${DECIMAL_GRADE.format(grade)} sur 20`;
}

export function formatNumber(value: number): string {
  return INTEGER.format(value);
}

/** Taille d'un fichier : « 4,7 Mo », « 240 Ko ». */
export function formatSize(bytes: number): string {
  const megabytes = bytes / (1024 * 1024);
  return megabytes >= 1
    ? `${DECIMAL.format(megabytes)} Mo`
    : `${INTEGER.format(Math.max(1, Math.round(bytes / 1024)))} Ko`;
}

/** « 1 sujet », « 3 sujets » (0 et 1 au singulier, comme en français). */
export function plural(count: number, singular: string, pluralForm: string): string {
  return `${formatNumber(count)} ${count > 1 ? pluralForm : singular}`;
}

/** Campagne 2027 (année des soutenances) → « 2026-2027 ». */
export function campaignYears(year: number): string {
  return `${year - 1}-${year}`;
}

/** Prénom et nom, ou `null` si le référentiel ne les donne pas. */
export function personName(person: Person | null | undefined): string | null {
  if (!person) return null;
  const name = [person.firstName, person.lastName].filter(Boolean).join(' ').trim();
  return name || null;
}

/**
 * Nom d'une personne, sinon « — » : enseignants partout, et étudiants sur les pages de l'enseignant
 * (l'API lui donne leurs noms).
 */
export function nameLabel(person: Person | null | undefined): string {
  return personName(person) ?? EMPTY;
}

/** Enseignant : son nom, sinon « — ». */
export function teacherLabel(person: Person | null | undefined): string {
  return nameLabel(person);
}

/**
 * Étudiant : son nom, sinon son identifiant. Le référentiel ne donne pas à un étudiant le nom des
 * autres étudiants : ce n'est pas une erreur, l'identifiant suffit.
 */
export function studentLabel(person: Person | null | undefined): string {
  return personName(person) ?? person?.id ?? EMPTY;
}

/** Personne quelconque : étudiant (`etu-…`) ou enseignant. */
export function personLabel(person: Person | null | undefined): string {
  return person?.id.startsWith('etu-') ? studentLabel(person) : teacherLabel(person);
}

/**
 * Auteur d'une opération (journal, historique d'un sujet) ou d'un dépôt (pages de la scolarité) :
 * son nom, sinon son identifiant (référentiel injoignable) ; le personnel administratif (`adm-…`),
 * absent du référentiel, devient « Scolarité (adm-0001) » ; « — » seulement sans auteur (`null` :
 * opération automatique).
 */
export function authorLabel(person: Person | null | undefined): string {
  const name = personName(person);
  if (name) return name;
  if (!person) return EMPTY;
  return person.id.startsWith('adm-') ? `Scolarité (${person.id})` : person.id;
}

/** Places d'un sujet : « 1 sur 2 », ou « Complet ». */
export function placesLabel(subject: SubjectSummary): string {
  if (subject.status === 'closed' || subject.placesLeft === 0) return 'Complet';
  if (subject.placesLeft === undefined) return EMPTY;
  return subject.capacity
    ? `${formatNumber(subject.placesLeft)} sur ${formatNumber(subject.capacity)}`
    : formatNumber(subject.placesLeft);
}

export const APPLICATION_STATUS_LABELS: Record<ApplicationStatus, string> = {
  pending: 'En attente',
  accepted: 'Acceptée',
  rejected: 'Refusée',
  withdrawn: 'Retirée',
};

export const SUBJECT_STATUS_LABELS: Record<SubjectStatus, string> = {
  draft: 'Brouillon',
  submitted: 'Soumis',
  'in-review': 'En vérification',
  'changes-requested': 'À modifier',
  validated: 'Validé',
  rejected: 'Refusé',
  closed: 'Clôturé',
};

export const DOCUMENT_TYPE_LABELS: Record<DocumentType, string> = {
  authorization: 'Autorisation de soutenance',
  thesis: 'Mémoire final',
  'plagiarism-report': 'Rapport de plagiat',
  'defense-report': 'Rapport de soutenance',
};

export const JURY_ROLE_LABELS: Record<JuryRole, string> = {
  president: 'Président',
  examiner: 'Examinateur',
  supervisor: 'Encadrant',
};

export const JURY_DECISION_LABELS: Record<JuryDecision, string> = {
  passed: 'Admis',
  'passed-with-corrections': 'Admis avec corrections',
  deferred: 'Ajourné',
};

export const DEFENSE_STATUS_LABELS: Record<DefenseStatus, string> = {
  scheduled: 'Programmée',
  'report-filed': 'Rapport déposé',
  archived: 'Archivée',
};

export const CAMPAIGN_PHASE_LABELS: Record<CampaignPhase, string> = {
  proposals: 'Propositions de sujets',
  review: 'Vérification des sujets',
  applications: 'Candidatures',
  assignment: 'Affectations',
  defenses: 'Soutenances',
  closed: 'Campagne close',
};

/** Événement d'un avis (`Notification.event`). */
export const NOTIFICATION_EVENT_LABELS: Record<string, string> = {
  SUJET_DECISION: 'Décision sur un sujet',
  CANDIDATURE_NOUVELLE: 'Nouvelle candidature',
  SUJET_A_VERIFIER: 'Sujet à vérifier',
  CANDIDATURE_DECISION: 'Décision sur une candidature',
  CANDIDATURE_RETIREE: 'Candidature retirée',
  AFFECTATION_ANNULEE: 'Affectation annulée',
  AUTORISATION_DEPOSEE: 'Autorisation de soutenance',
  PIECE_DEPOSEE: 'Pièce déposée',
  DOSSIER_COMPLET: 'Dossier complet',
  SOUTENANCE_PROGRAMMEE: 'Soutenance',
  RAPPORT_DEPOSE: 'Rapport de soutenance',
  RAPPORT_SUIVI: 'Rapport de soutenance',
  DOSSIER_ARCHIVE: 'Dossier archivé',
  RAPPEL_PIECE: 'Rappel de pièce',
};

/** Libellé d'une clé connue, sinon la clé elle-même (jamais de case vide). */
export function labelOf(labels: Record<string, string>, key: string): string {
  return labels[key] ?? key;
}
