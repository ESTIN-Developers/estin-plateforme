import { Inject, Injectable, Logger } from '@nestjs/common';
import { toCsv } from '../common/csv.js';
import { localDay, localInstant, localTime, pfeTimeZone } from '../common/dates.js';
import { escapeLike, normalizeText } from '../common/text.js';
import { PfePrismaService } from '../database/pfe-prisma.service.js';
import type { CategorieJournal, JournalEntry, Prisma } from '../generated/prisma/client.js';
import { ReferentielClient, isPersonId, type Person } from '../referentiel/referentiel.client.js';
import { personView, type PersonView } from '../subjects/subjects.dto.js';
import {
  ACTIVITY_EXPORT,
  type ActivityExportFile,
  type ActivityFilter,
  type ActivityPage,
  type ActivityQuery,
} from './activity-log.dto.js';

/**
 * Opération à inscrire au journal (ajout seul). Auteur : identifiant du référentiel ou du jeton
 * (`etu-…`, `ens-…`, `adm-…`), `null` pour une opération automatique. Jamais de nom de personne
 * dans `objet` ni `detail` : les noms s'affichent à la lecture, via le référentiel.
 */
export interface ActivityEntry {
  personId: string | null;
  category: CategorieJournal;
  action: string;
  object: string;
  /** Cote du sujet ou de la soutenance concernés, pour l'historique d'un objet. */
  ref?: string;
  detail?: string;
}

/** Client Prisma du module ou transaction en cours (`prisma.$transaction(async (tx) => …)`). */
export type PfeDb = Prisma.TransactionClient;

/** Catégorie du contrat (`ActivityCategory`). */
export type ActivityCategory =
  'subject' | 'assignment' | 'document' | 'defense' | 'access' | 'account' | 'setting';

export const ACTIVITY_CATEGORIES: Record<CategorieJournal, ActivityCategory> = {
  SUJET: 'subject',
  AFFECTATION: 'assignment',
  DOCUMENT: 'document',
  SOUTENANCE: 'defense',
  ACCES: 'access',
  COMPTE: 'account',
  PARAMETRE: 'setting',
};

/** Catégorie en base pour une catégorie du contrat (filtre `category`). */
const JOURNAL_CATEGORIES = Object.fromEntries(
  Object.entries(ACTIVITY_CATEGORIES).map(([stored, category]) => [category, stored]),
) as Record<ActivityCategory, CategorieJournal>;

/** Profil de l'auteur dans l'export (ancien `LIBELLE_ROLE`), d'après le préfixe de son identifiant. */
const AUTHOR_PROFILES: [prefix: string, label: string][] = [
  ['etu-', 'Étudiant'],
  ['ens-', 'Enseignant'],
  ['adm-', 'Administration'],
];

/** Ligne du journal au format du contrat (`ActivityEntry`). */
export interface ActivityEntryView {
  id: number;
  category: ActivityCategory;
  action: string;
  at: string;
  /**
   * Auteur : son identifiant toujours, ses noms lus dans le référentiel (`null` quand le
   * référentiel ne le résout pas : P2 injoignable, personne inconnue, personnel administratif
   * `adm-…`) ; `null` seulement pour une opération automatique.
   */
  person: PersonView | null;
  target: string | null;
  detail: string | null;
}

/** Au plus 200 opérations dans l'historique d'un objet (comme l'ancien `historique`). */
const HISTORY_LIMIT = 200;

/**
 * Journal des opérations (code:apps/api/src/core/journal/journal.service.ts : `ecrire`,
 * `historique`, `lister`, `exporterCsv`, `filtre`). Ajout seul : un déclencheur refuse UPDATE et
 * DELETE. Les auteurs sont des identifiants ; leurs noms sont lus dans le référentiel à l'affichage
 * (noms `null` s'il ne les résout pas, l'identifiant reste), jamais écrits dans le journal.
 */
@Injectable()
export class ActivityLogService {
  private readonly logger = new Logger('PfeActivityLog');
  private readonly timeZone = pfeTimeZone();

  constructor(
    @Inject(PfePrismaService) private readonly prisma: PfePrismaService,
    @Inject(ReferentielClient) private readonly referentiel: ReferentielClient,
  ) {}

  async write(entry: ActivityEntry, db: PfeDb = this.prisma): Promise<void> {
    await db.journalEntry.create({
      data: {
        personId: entry.personId,
        categorie: entry.category,
        action: entry.action,
        objet: entry.object,
        cote: entry.ref ?? null,
        detail: entry.detail ?? null,
      },
    });
  }

  /** Historique d'un objet (sujet, soutenance) par sa cote : les opérations les plus récentes d'abord. */
  async historyOf(ref: string): Promise<ActivityEntryView[]> {
    const entries = await this.prisma.journalEntry.findMany({
      where: { cote: ref },
      orderBy: { id: 'desc' },
      take: HISTORY_LIMIT,
    });
    return this.toViews(entries);
  }

  /** Lignes du journal au format du contrat, auteurs résolus en un seul appel au référentiel. */
  async toViews(entries: JournalEntry[]): Promise<ActivityEntryView[]> {
    const people = await this.authors(entries);
    return entries.map((entry) => ({
      id: entry.id,
      category: ACTIVITY_CATEGORIES[entry.categorie],
      action: entry.action,
      at: entry.createdAt.toISOString(),
      person: entry.personId ? personView(entry.personId, people.get(entry.personId)) : null,
      target: entry.objet,
      detail: entry.detail,
    }));
  }

  /**
   * Page du journal (ancien `lister`) : les opérations les plus récentes en premier (date, puis
   * ordre d'écriture), filtrées par `q`, `category` et `since`.
   */
  async list(query: ActivityQuery): Promise<ActivityPage> {
    const where = await this.where(query);
    const [entries, totalItems] = await Promise.all([
      this.prisma.journalEntry.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.journalEntry.count({ where }),
    ]);
    return {
      data: await this.toViews(entries),
      pagination: {
        page: query.page,
        pageSize: query.pageSize,
        totalItems,
        totalPages: Math.ceil(totalItems / query.pageSize),
      },
    };
  }

  /**
   * Export CSV du journal filtré (ancien `exporterCsv`) : au plus 50 000 opérations, les plus
   * récentes en premier. Colonnes : Date (« AAAA-MM-JJ HH:MM », heure de l'établissement, comme
   * à l'écran ; un tableur la lit comme une date), Auteur (prénom et nom lus dans le référentiel,
   * sinon l'identifiant ; « Plateforme » pour une opération automatique), Profil (d'après
   * l'identifiant), Opération, Objet, Détail.
   */
  async exportCsv(filter: ActivityFilter): Promise<ActivityExportFile> {
    const entries = await this.prisma.journalEntry.findMany({
      where: await this.where(filter),
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: ACTIVITY_EXPORT.maxRows,
    });
    const people = await this.authors(entries);
    const rows = entries.map((entry) => [
      `${localDay(entry.createdAt, this.timeZone)} ${localTime(entry.createdAt, this.timeZone)}`,
      authorName(entry.personId, people),
      authorProfile(entry.personId),
      entry.action,
      entry.objet,
      entry.detail ?? '',
    ]);
    return {
      fileName: ACTIVITY_EXPORT.fileName,
      contentType: ACTIVITY_EXPORT.contentType,
      content: Buffer.from(toCsv([...ACTIVITY_EXPORT.header], rows), 'utf8'),
    };
  }

  /** Filtres du journal (ancien `filtre`). */
  private async where(filter: ActivityFilter): Promise<Prisma.JournalEntryWhereInput> {
    const where: Prisma.JournalEntryWhereInput = {};
    if (filter.category) where.categorie = JOURNAL_CATEGORIES[filter.category];
    if (filter.since) where.createdAt = { gte: localInstant(filter.since, '00:00', this.timeZone) };
    if (filter.q) {
      const contains = { contains: escapeLike(filter.q), mode: 'insensitive' as const };
      const named = await this.authorsNamed(filter.q);
      where.OR = [
        { objet: contains },
        { cote: contains },
        { action: contains },
        { detail: contains },
        { personId: contains },
        ...(named.length > 0 ? [{ personId: { in: named } }] : []),
      ];
    }
    return where;
  }

  /**
   * Auteurs du journal dont le prénom, le nom ou « prénom nom » contient la recherche, sans tenir
   * compte des accents ni des majuscules (ancien `acteur.nom`/`acteur.prenom`, désormais lus dans le
   * référentiel). Référentiel injoignable : aucun.
   */
  private async authorsNamed(q: string): Promise<string[]> {
    const search = normalizeText(q);
    if (search === '') return [];
    const groups = await this.prisma.journalEntry.groupBy({
      by: ['personId'],
      where: { personId: { not: null } },
    });
    const ids = groups.map((group) => group.personId).filter((id) => id !== null && isPersonId(id));
    if (ids.length === 0) return [];
    const people = await this.people(ids as string[]);
    return [...people.values()]
      .filter((person) => person !== null)
      .filter(({ firstName, lastName }) =>
        [firstName, lastName, `${firstName} ${lastName}`, `${lastName} ${firstName}`].some((name) =>
          normalizeText(name).includes(search),
        ),
      )
      .map((person) => person.id);
  }

  /** Auteurs des opérations, en un seul appel au référentiel. */
  private authors(entries: JournalEntry[]): Promise<Map<string, Person | null>> {
    return this.people(entries.map((entry) => entry.personId).filter((id) => id !== null));
  }

  /**
   * Personnes lues dans le référentiel. Le client ne lève pas (P2 injoignable : `null`) ; une
   * erreur inattendue donne aussi des auteurs sans nom, jamais un journal illisible.
   */
  private async people(ids: string[]): Promise<Map<string, Person | null>> {
    if (ids.length === 0) return new Map();
    try {
      return await this.referentiel.getPeople(ids);
    } catch (error) {
      this.logger.warn(
        `Auteurs du journal non résolus : ${error instanceof Error ? error.message : String(error)}`,
      );
      return new Map();
    }
  }
}

/** Auteur dans l'export : prénom et nom, sinon l'identifiant ; « Plateforme » sans auteur. */
function authorName(personId: string | null, people: Map<string, Person | null>): string {
  if (personId === null) return 'Plateforme';
  const person = people.get(personId);
  return person ? `${person.firstName} ${person.lastName}` : personId;
}

/** Profil dans l'export : d'après le préfixe de l'identifiant ; « Automatique » sans auteur. */
function authorProfile(personId: string | null): string {
  if (personId === null) return 'Automatique';
  return AUTHOR_PROFILES.find(([prefix]) => personId.startsWith(prefix))?.[1] ?? '';
}
