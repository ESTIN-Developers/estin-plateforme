import { IdParamPipe, rules, type BodyRules } from '../common/validation.js';
import type { Pagination } from '../subjects/subjects.dto.js';

/**
 * Paramètres et réponses des routes des avis (contrat : tag `notifications`, schémas Notification et
 * NotificationSettings, paramètre NotificationId).
 */

/**
 * Événements réglables, dans l'ordre des réglages (clés et ordre de l'ancienne application,
 * code:apps/api/src/core/mail/evenements.ts) : avis « passifs », qui suivent une opération. Les
 * réglages (`reglages_notification`) disent lesquels donnent lieu à un avis ; sans réglage
 * enregistré, tous.
 */
export const NOTIFICATION_SETTING_EVENTS = [
  /** Sujet validé, à modifier ou refusé → l'enseignant. */
  'SUJET_DECISION',
  /** Nouvelle candidature sur un sujet → l'enseignant. */
  'CANDIDATURE_NOUVELLE',
  /** Sujet soumis ou modifié, à vérifier → la scolarité. */
  'SUJET_A_VERIFIER',
  /** Candidature acceptée ou refusée → l'étudiant. */
  'CANDIDATURE_DECISION',
  /** Candidature retirée → l'enseignant. */
  'CANDIDATURE_RETIREE',
  /** Affectation annulée par la scolarité → l'étudiant et l'encadrant. */
  'AFFECTATION_ANNULEE',
  /** Autorisation de soutenance déposée → l'étudiant. */
  'AUTORISATION_DEPOSEE',
  /** Mémoire ou rapport de plagiat déposé → l'encadrant. */
  'PIECE_DEPOSEE',
  /** Dossier complet, à programmer → la scolarité. */
  'DOSSIER_COMPLET',
  /** Soutenance programmée, déplacée ou annulée → l'étudiant et les membres du jury. */
  'SOUTENANCE_PROGRAMMEE',
  /** Rapport de soutenance déposé → l'étudiant. */
  'RAPPORT_DEPOSE',
  /** Rapport de soutenance déposé, pour suivi → l'encadrant et la scolarité. */
  'RAPPORT_SUIVI',
  /** Dossier archivé → l'étudiant et l'encadrant. */
  'DOSSIER_ARCHIVE',
] as const;

export type NotificationSettingEvent = (typeof NOTIFICATION_SETTING_EVENTS)[number];

/**
 * Avis que la scolarité déclenche elle-même : toujours déposés, hors des réglages (R39), comme dans
 * l'ancienne application (seul le courriel en dépendait). Le rappel de pièce manquante va à qui doit
 * la déposer, et la réponse du rappel nomme ce destinataire : l'avis ne peut pas être supprimé.
 */
export const ALWAYS_SENT_EVENTS = [
  /** Rappel de pièce manquante (`sendProjectReminder`) → qui doit la déposer. */
  'RAPPEL_PIECE',
] as const;

export type NotificationEvent = NotificationSettingEvent | (typeof ALWAYS_SENT_EVENTS)[number];

/** Avis au format du contrat (`Notification`). */
export interface NotificationView {
  id: number;
  event: NotificationEvent | (string & {});
  /** Texte de l'avis, en français, écrit à partir de l'événement (cotes, dates, motifs ; aucun nom). */
  message: string;
  /** Chemin de la page du module concernée (`/pfe/…`). */
  link: string | null;
  createdAt: string;
  read: boolean;
}

export interface NotificationPage {
  data: NotificationView[];
  pagination: Pagination;
}

export interface NotificationQuery {
  page: number;
  pageSize: number;
}

export const NOTIFICATION_QUERY_RULES = {
  page: rules.optional(rules.integer({ min: 1, max: 100_000 }, 'La page va de 1 à 100 000.'), 1),
  pageSize: rules.optional(
    rules.integer({ min: 1, max: 100 }, "Le nombre d'avis par page va de 1 à 100."),
    25,
  ),
} satisfies BodyRules<NotificationQuery>;

/** Identifiant d'un avis dans un chemin (`NotificationId` du contrat : entier ≥ 1). */
export const notificationIdPipe = () =>
  new IdParamPipe('notificationId', "L'identifiant de l'avis est un entier positif.");

// ------------------------------------------------------------------ Réglages

export interface NotificationSetting {
  key: NotificationSettingEvent;
  enabled: boolean;
}

/** Réglages des avis (`NotificationSettings`) : les 13 événements réglables, dans l'ordre. */
export interface NotificationSettingsView {
  events: NotificationSetting[];
}

/**
 * Choix à enregistrer (ancien `ReglagesCourrielDto.evenements`) : seulement les événements à
 * changer ; un événement absent garde son réglage ; donné deux fois, le dernier choix l'emporte.
 */
export interface NotificationSettingsInput {
  events: NotificationSetting[];
}

export const NOTIFICATION_SETTINGS_RULES = {
  events: rules.objectList(
    {
      key: rules.oneOf(
        NOTIFICATION_SETTING_EVENTS,
        "Cet événement n'existe pas dans les réglages des avis.",
      ),
      enabled: rules.boolean("Indiquez si l'événement donne lieu à un avis."),
    } satisfies BodyRules<NotificationSetting>,
    { maxItems: NOTIFICATION_SETTING_EVENTS.length },
    {
      type: 'Donnez la liste des événements { key, enabled }.',
      maxItems: `La liste compte ${NOTIFICATION_SETTING_EVENTS.length} événements au maximum.`,
      itemType: 'Chaque événement est un objet { key, enabled }.',
    },
  ),
} satisfies BodyRules<NotificationSettingsInput>;
