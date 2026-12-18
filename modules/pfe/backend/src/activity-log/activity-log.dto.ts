import { rules, type BodyRules } from '../common/validation.js';
import type { Pagination } from '../subjects/subjects.dto.js';
import type { ActivityCategory, ActivityEntryView } from './activity-log.service.js';

/**
 * Paramètres et réponses des routes du journal (contrat : tag `activity-log`, paramètres Search,
 * ActivityCategory, Since, Page et PageSize ; schéma ActivityEntry). Filtres repris de l'ancien
 * code:apps/api/src/core/journal/dto/journal-query.dto.ts (`q`, `categorie`, `depuis`).
 */

/** Catégories du contrat (`ActivityCategory`), dans l'ordre de l'ancienne énumération. */
export const ACTIVITY_CATEGORY_VALUES = [
  'subject',
  'assignment',
  'document',
  'defense',
  'access',
  'account',
  'setting',
] as const satisfies readonly ActivityCategory[];

/** Filtres du journal (écran et export). */
export interface ActivityFilter {
  /**
   * Objet, cote, opération ou détail (sans tenir compte des majuscules), identifiant de l'auteur, ou
   * prénom et nom de l'auteur lus dans le référentiel (sans tenir compte des accents).
   */
  q?: string;
  category?: ActivityCategory;
  /** Opérations à partir de ce jour (AAAA-MM-JJ), minuit heure de l'établissement. */
  since?: string;
}

export interface ActivityQuery extends ActivityFilter {
  page: number;
  pageSize: number;
}

export interface ActivityPage {
  data: ActivityEntryView[];
  pagination: Pagination;
}

const filterRules = {
  q: rules.optional(rules.string({ max: 100 }, 'La recherche fait 100 caractères au maximum.')),
  category: rules.optional(
    rules.oneOf(
      ACTIVITY_CATEGORY_VALUES,
      "Ce type d'opération n'existe pas : subject, assignment, document, defense, access, account ou setting.",
    ),
  ),
  since: rules.optional(rules.date('Saisissez une date valide, au format AAAA-MM-JJ.')),
};

export const ACTIVITY_FILTER_RULES = filterRules satisfies BodyRules<ActivityFilter>;

export const ACTIVITY_QUERY_RULES = {
  ...filterRules,
  page: rules.optional(rules.integer({ min: 1, max: 100_000 }, 'La page va de 1 à 100 000.'), 1),
  pageSize: rules.optional(
    rules.integer({ min: 1, max: 100 }, "Le nombre d'opérations par page va de 1 à 100."),
    25,
  ),
} satisfies BodyRules<ActivityQuery>;

/** Export du journal : fichier CSV en pièce jointe (ancien `journal_pfe.csv`). */
export interface ActivityExportFile {
  fileName: string;
  contentType: string;
  content: Buffer;
}

export const ACTIVITY_EXPORT = {
  fileName: 'journal_pfe.csv',
  contentType: 'text/csv; charset=utf-8',
  /** Au plus 50 000 opérations, les plus récentes (ancien `take: 50_000`). */
  maxRows: 50_000,
  header: ['Date', 'Auteur', 'Profil', 'Opération', 'Objet', 'Détail'],
} as const;
