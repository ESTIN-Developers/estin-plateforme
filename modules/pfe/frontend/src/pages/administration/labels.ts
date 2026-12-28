import type {
  ActivityCategory,
  AssignmentState,
  CancellationBlocker,
  NotificationSettingKey,
  ProjectFilter,
  SubjectReviewTab,
} from '../../api';

/** Libellés propres aux pages de la scolarité. */

export const REVIEW_TABS: { tab: SubjectReviewTab; label: string; caption: string }[] = [
  { tab: 'to-review', label: 'À vérifier', caption: 'Sujets à vérifier' },
  { tab: 'changes-requested', label: 'À modifier', caption: 'Sujets à modifier' },
  { tab: 'validated', label: 'Validés', caption: 'Sujets validés' },
  { tab: 'rejected', label: 'Refusés', caption: 'Sujets refusés' },
];

export const ASSIGNMENT_STATE_LABELS: Record<AssignmentState, string> = {
  assigned: 'Affecté',
  pending: 'En attente',
  unassigned: 'Sans sujet',
};

/**
 * Affectation qui ne peut plus être annulée (N-3) : la raison, à la place du bouton. Mêmes cas que
 * les refus de l'annulation (409) ; une soutenance tenue n'est pas « programmée » (M-5).
 */
export const CANCELLATION_BLOCKER_LABELS: Record<CancellationBlocker, string> = {
  'defense-scheduled': 'Non annulable\u00a0: soutenance programmée',
  'defense-held': 'Non annulable\u00a0: soutenance tenue',
  documents: 'Non annulable\u00a0: pièces déposées',
};

/** Filtres de l'état des affectations, dans l'ordre de l'ancienne page. */
export const ASSIGNMENT_STATE_FILTERS: { state: AssignmentState | 'all'; label: string }[] = [
  { state: 'all', label: 'Tous' },
  { state: 'assigned', label: 'Affectés' },
  { state: 'pending', label: 'En attente' },
  { state: 'unassigned', label: 'Sans sujet' },
];

export const PROJECT_FILTERS: { filter: ProjectFilter; label: string }[] = [
  { filter: 'all', label: 'Tous' },
  { filter: 'complete', label: 'Complets à programmer' },
  { filter: 'incomplete', label: 'Incomplets' },
  { filter: 'scheduled', label: 'Programmés' },
];

export const ACTIVITY_CATEGORY_LABELS: Record<ActivityCategory, string> = {
  subject: 'Sujets',
  assignment: 'Affectations',
  document: 'Pièces',
  defense: 'Soutenances',
  access: 'Accès refusés',
  account: 'Comptes',
  setting: 'Paramètres',
};

/** Contrôles automatiques d'un sujet avant décision (`listSubjectChecks`). */
export const SUBJECT_CHECK_LABELS: Record<string, string> = {
  SUPERVISOR_DOMAIN: "Domaine de l'encadrant",
  TEACHER_QUOTA: "Quota de l'encadrant",
  SIMILAR_TITLES: 'Titres proches',
};

/** Contrôles de l'état des affectations (`listAssignmentChecks`). */
export const ASSIGNMENT_CHECK_LABELS: Record<string, string> = {
  CAPACITY: 'Places des sujets',
  SUBJECT_STATUS: 'Statut des sujets affectés',
  ACCEPTED_WITHOUT_ASSIGNMENT: 'Candidatures acceptées',
  PENDING_AFTER_ASSIGNMENT: 'Candidatures en attente après affectation',
  SUBJECTS_WITHOUT_APPLICATION: 'Sujets sans candidature',
  SUBJECTS_WITHOUT_ASSIGNMENT: 'Sujets sans affectation',
};

/** Vérifications d'une programmation (`verifyDefenseSchedule`, `detail.checks` d'un conflit). */
export const SCHEDULE_CHECK_LABELS: Record<string, string> = {
  PROJECT: 'Dossier',
  TIME_SLOT: 'Créneau',
  ROOM: 'Salle',
  JURY: 'Composition du jury',
  JURY_MEMBERS: 'Disponibilité du jury',
  STUDENT: 'Étudiant',
};

/**
 * Événements réglables des avis, dans l'ordre de `NotificationSettings`, avec leurs destinataires
 * (contrat). `SUJET_A_VERIFIER` et `DOSSIER_COMPLET` vont à la scolarité, que le module ne sait pas
 * encore lister : aujourd'hui sans destinataire, leur réglage est sans effet.
 */
export const NOTIFICATION_SETTINGS: {
  key: NotificationSettingKey;
  label: string;
  recipients: string;
  noRecipient?: true;
}[] = [
  {
    key: 'SUJET_DECISION',
    label: 'Décision sur un sujet (validé, à modifier ou refusé)',
    recipients: "L'enseignant",
  },
  { key: 'CANDIDATURE_NOUVELLE', label: 'Nouvelle candidature', recipients: "L'enseignant" },
  {
    key: 'SUJET_A_VERIFIER',
    label: 'Sujet à vérifier',
    recipients: 'La scolarité',
    noRecipient: true,
  },
  {
    key: 'CANDIDATURE_DECISION',
    label: 'Candidature acceptée ou refusée',
    recipients: "L'étudiant",
  },
  { key: 'CANDIDATURE_RETIREE', label: 'Candidature retirée', recipients: "L'enseignant" },
  {
    key: 'AFFECTATION_ANNULEE',
    label: 'Affectation annulée',
    recipients: "L'étudiant et l'encadrant",
  },
  {
    key: 'AUTORISATION_DEPOSEE',
    label: 'Autorisation de soutenance déposée',
    recipients: "L'étudiant",
  },
  {
    key: 'PIECE_DEPOSEE',
    label: 'Mémoire ou rapport de plagiat déposé',
    recipients: "L'encadrant",
  },
  {
    key: 'DOSSIER_COMPLET',
    label: 'Dossier complet',
    recipients: 'La scolarité',
    noRecipient: true,
  },
  {
    key: 'SOUTENANCE_PROGRAMMEE',
    label: 'Soutenance programmée, déplacée ou annulée',
    recipients: "L'étudiant et le jury",
  },
  { key: 'RAPPORT_DEPOSE', label: 'Rapport de soutenance déposé', recipients: "L'étudiant" },
  {
    key: 'RAPPORT_SUIVI',
    label: 'Suivi du rapport de soutenance',
    recipients: "L'encadrant",
  },
  { key: 'DOSSIER_ARCHIVE', label: 'Dossier archivé', recipients: "L'étudiant et l'encadrant" },
];
