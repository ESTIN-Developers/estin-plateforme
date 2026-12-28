import { Inject, Injectable, Logger } from '@nestjs/common';
import { ErrorCode } from '@estin/shell-errors';
import { ApiException } from '@estin/shell-nest';
import { ActivityLogService, type PfeDb } from '../activity-log/activity-log.service.js';
import { CampaignsService } from '../campaigns/campaigns.service.js';
import { isAdministration, isStudent, isTeacher, type Actor } from '../common/current-actor.js';
import { PFE_ERRORS } from '../common/pfe-errors.js';
import { frenchList, normalizeText, readableSize } from '../common/text.js';
import { validationFailed } from '../common/validation.js';
import { PfePrismaService } from '../database/pfe-prisma.service.js';
import type {
  Campagne,
  Document,
  JuryMembre,
  Prisma,
  Soutenance,
  TypeDocument,
} from '../generated/prisma/client.js';
import { NOTIFICATION_LINKS } from '../notifications/notification-links.js';
import { NotificationsService, type Notice } from '../notifications/notifications.service.js';
import {
  ReferentielClient,
  isStudentId,
  type Person,
  type Room,
  type Student,
} from '../referentiel/referentiel.client.js';
import { StorageService, isPdf } from '../storage/storage.service.js';
import { personView, type SubjectSummaryView } from '../subjects/subjects.dto.js';
import { SUBJECT_INCLUDE, SubjectsService } from '../subjects/subjects.service.js';
import {
  DOCUMENT_IN_SENTENCE,
  DOCUMENT_LABELS,
  DOCUMENT_ORDER,
  DOCUMENT_TYPE,
  JURY_DECISIONS,
  JURY_ORDER,
  JURY_ROLES,
  REQUIRED_DOCUMENTS,
  TYPE_COLUMN,
  UPLOAD_ACTIONS,
  documentFileName,
  documentTypeInvalid,
  type DefenseView,
  type DocumentView,
  type DownloadFile,
  type ProjectFilter,
  type ProjectPage,
  type ProjectQuery,
  type ProjectSummaryView,
  type ProjectView,
  type UploadInput,
} from './projects.dto.js';

/** Dossier lu en entier : sujet, toutes les versions des pièces (plus récente d'abord), soutenance et jury. */
const PROJECT_INCLUDE = {
  sujet: { include: SUBJECT_INCLUDE },
  documents: { orderBy: [{ version: 'desc' }, { id: 'desc' }] },
  soutenance: { include: { jury: true } },
} satisfies Prisma.AffectationInclude;
type LoadedProject = Prisma.AffectationGetPayload<{ include: typeof PROJECT_INCLUDE }>;

/** Dossier d'une liste : types des pièces déposées et cote de la soutenance seulement. */
const LIST_INCLUDE = {
  sujet: { include: SUBJECT_INCLUDE },
  documents: { select: { type: true } },
  soutenance: { select: { ref: true } },
} satisfies Prisma.AffectationInclude;
type ListedProject = Prisma.AffectationGetPayload<{ include: typeof LIST_INCLUDE }>;

/** Ce dont le contrôle d'accès a besoin : l'étudiant, l'encadrant, le jury. */
type ProjectAccess = Pick<LoadedProject, 'id' | 'studentId'> & {
  sujet: { ref: string; teacherId: string };
  soutenance: { jury: { teacherId: string }[] } | null;
};

const NOT_FOUND = "Ce dossier n'existe pas.";
const DOCUMENT_NOT_FOUND = "Ce document n'existe pas.";
const OUT_OF_SCOPE =
  "Ce dossier n'est consultable que par l'étudiant concerné, son encadrant, les membres de son jury et la scolarité. Votre tentative est enregistrée dans le journal.";
const ATTESTATION_REQUIRED = 'Cochez la case pour attester que le travail est prêt.';
const FILE_REQUIRED = 'Choisissez le fichier à déposer.';
const NOT_A_PDF = "Le fichier n'est pas un PDF. Exportez-le en PDF puis déposez-le de nouveau.";

const collator = new Intl.Collator('fr', { sensitivity: 'base' });

/**
 * Dossier numérique du PFE : pièces déposées et leurs versions, accès, rappels, suivi. Reprend
 * code:apps/api/src/modules/dossier/dossier.service.ts (`monDossier`, `vue`, `lister`, `encadres`,
 * `deposer`, `controler`, `enregistrer`, `telecharger`, `rappel`, `exigerAcces`, `possibiliteDepot`).
 * Le dossier est l'affectation : `projectId` = identifiant de l'affectation.
 *
 * Accès (ancien `exigerAcces`) : l'étudiant, son encadrant, les membres de son jury et la scolarité ;
 * tout refus est inscrit au journal (catégorie ACCES), puis 404 en lecture du dossier (contrat),
 * 403 PFE_NOT_IN_SCOPE au dépôt et au téléchargement.
 *
 * Dépôt : contrôles (portée, pièce de l'acteur, campagne, état du dossier, attestation, PDF, taille),
 * fichier stocké, puis transaction qui prend D'ABORD la ligne de l'affectation (`FOR UPDATE`, même
 * ligne que l'annulation de la tâche 8, qui la prend en dernier : aucun interblocage), relit l'état et
 * ajoute la version ; le fichier est retiré si la transaction échoue.
 *
 * Données : identifiants seulement. Aucun nom de personne dans le journal, les avis ni les pièces (nom
 * de fichier généré) ; les noms s'affichent à la lecture, via le référentiel. Un étudiant lit sa
 * propre fiche (`getStudent`) : P2 lui refuse la liste des étudiants.
 */
@Injectable()
export class ProjectsService {
  private readonly logger = new Logger('ProjectsService');

  constructor(
    @Inject(PfePrismaService) private readonly prisma: PfePrismaService,
    @Inject(CampaignsService) private readonly campaigns: CampaignsService,
    @Inject(SubjectsService) private readonly subjects: SubjectsService,
    @Inject(ActivityLogService) private readonly activityLog: ActivityLogService,
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
    @Inject(ReferentielClient) private readonly referentiel: ReferentielClient,
    @Inject(StorageService) private readonly storage: StorageService,
  ) {}

  // ---------------------------------------------------------------- Lecture

  /** Dossier de l'étudiant connecté, `null` s'il n'est pas affecté (ancien `monDossier`). */
  async getMine(actor: Actor): Promise<{ project: ProjectView | null }> {
    const project = await this.prisma.affectation.findUnique({
      where: { studentId: actor.personId },
      include: PROJECT_INCLUDE,
    });
    return { project: project ? await this.toView(actor, project) : null };
  }

  /** Dossier complet (ancien `vue`) ; hors de la portée de l'acteur : 404, refus journalisé. */
  async get(actor: Actor, id: number): Promise<ProjectView> {
    const project = await this.load(id);
    if (!canAccess(actor, project)) {
      await this.refuseAccess(actor, project);
      throw notFound();
    }
    return this.toView(actor, project);
  }

  /** Suivi des dossiers de la campagne en cours, pour la scolarité (ancien `lister`). */
  async list(query: ProjectQuery): Promise<ProjectPage> {
    const campaign = await this.campaigns.findCurrent();
    const projects = campaign
      ? (
          await this.prisma.affectation.findMany({
            where: { sujet: { campagneId: campaign.id } },
            include: LIST_INCLUDE,
          })
        ).filter((project) => matchesFilter(project, query.filter))
      : [];
    const students =
      projects.length > 0
        ? await this.referentiel.getStudents(projects.map((project) => project.studentId))
        : new Map<string, Student | null>();
    const search = normalizeText(query.q ?? '');
    const rows = projects
      .filter(
        (project) =>
          search === '' || matchesSearch(project, students.get(project.studentId) ?? null, search),
      )
      .sort(byStudentName(students));
    const page = rows.slice((query.page - 1) * query.pageSize, query.page * query.pageSize);
    return {
      data: await this.toSummaries(page, students),
      pagination: {
        page: query.page,
        pageSize: query.pageSize,
        totalItems: rows.length,
        totalPages: Math.ceil(rows.length / query.pageSize),
      },
    };
  }

  /** Étudiants encadrés par l'enseignant connecté et état de leur dossier (ancien `encadres`). */
  async listSupervised(actor: Actor): Promise<{ data: ProjectSummaryView[] }> {
    const campaign = await this.campaigns.findCurrent();
    if (!campaign) return { data: [] };
    const projects = await this.prisma.affectation.findMany({
      where: { sujet: { campagneId: campaign.id, teacherId: actor.personId } },
      include: LIST_INCLUDE,
    });
    const people =
      projects.length > 0
        ? await this.referentiel.getPeople(projects.map((project) => project.studentId))
        : new Map<string, Person | null>();
    const byName = byStudentName(people);
    projects.sort((a, b) => a.sujet.ref.localeCompare(b.sujet.ref) || byName(a, b));
    return { data: await this.toSummaries(projects, people) };
  }

  // ---------------------------------------------------------------- Dépôt

  /**
   * Dépose une nouvelle version d'une pièce (anciens `deposer`, `controler` et `enregistrer`) :
   * autorisation par l'encadrant (avec attestation), mémoire et rapport de plagiat par l'étudiant,
   * une fois l'autorisation déposée ; plus rien après la programmation de la soutenance ou l'archivage.
   */
  async upload(
    actor: Actor,
    id: number,
    input: UploadInput,
    content: Buffer | undefined,
  ): Promise<DocumentView> {
    const type = TYPE_COLUMN[input.type];
    const project = await this.load(id);
    if (!canAccess(actor, project)) {
      await this.refuseAccess(actor, project);
      throw outOfScope();
    }
    requireUploader(actor, project, type);
    const campaign = await this.uploadCampaign(project);
    requireUploadable(project, type, campaign);
    if (type === 'AUTORISATION' && !input.attestation) {
      throw validationFailed(
        [{ path: 'attestation', rule: 'REQUIRED', message: ATTESTATION_REQUIRED }],
        ATTESTATION_REQUIRED,
      );
    }
    const file = checkFile(
      content,
      type === 'MEMOIRE' ? campaign.tailleMaxMemoireMo : campaign.tailleMaxDocumentMo,
    );
    await this.scanFile(file);

    const stored = await this.storage.save(file);
    let document: Document;
    try {
      document = await this.prisma.$transaction(async (tx) => {
        await lockProject(tx, id);
        const fresh = await tx.affectation.findUnique({ where: { id }, include: PROJECT_INCLUDE });
        if (!fresh) throw notFound();
        requireUploadable(fresh, type, campaign);
        const previous = fresh.documents.find((d) => d.type === type) ?? null;
        const version = (previous?.version ?? 0) + 1;
        const ref = fresh.sujet.ref;
        const created = await tx.document.create({
          data: {
            affectationId: id,
            type,
            version,
            nomFichier: documentFileName(ref, type, version),
            cleStockage: stored.key,
            taille: stored.size,
            sha256: stored.sha256,
            deposeParId: actor.personId,
          },
        });
        await this.activityLog.write(
          {
            personId: actor.personId,
            category: 'DOCUMENT',
            action: UPLOAD_ACTIONS[type][previous ? 1 : 0],
            object: `${ref} · ${fresh.studentId}`,
            ref,
            detail: previous
              ? `version ${version} remplace la version ${previous.version}`
              : `${created.nomFichier}, ${readableSize(created.taille)}`,
          },
          tx,
        );
        await this.notifications.send([uploadNotice(fresh, type, previous !== null)], tx);
        return created;
      });
    } catch (error) {
      await this.storage.remove(stored.key).catch((cleanup: unknown) => {
        this.logger.error(`Fichier ${stored.key} non retiré après un dépôt refusé`, cleanup);
      });
      throw error;
    }
    const [view] = await this.toDocumentViews(actor, [document]);
    return view as DocumentView;
  }

  /**
   * Analyse antivirale avant stockage : HORS PÉRIMÈTRE (spec, non-objectifs : pas de ClamAV). Point
   * d'accroche laissé à la place de l'ancien `antivirus.exigerSain` ; aucun fichier n'est analysé.
   */
  private async scanFile(content: Buffer): Promise<void> {
    void content;
  }

  // ---------------------------------------------------------------- Téléchargement

  /** Fichier d'une pièce (ancien `telecharger`) ; hors portée : 403, refus journalisé. */
  async download(actor: Actor, documentId: number): Promise<DownloadFile> {
    const document = await this.prisma.document.findUnique({ where: { id: documentId } });
    if (!document) {
      throw ApiException.fromCatalogue(ErrorCode.RESOURCE_NOT_FOUND, undefined, DOCUMENT_NOT_FOUND);
    }
    const project = await this.load(document.affectationId);
    if (!canAccess(actor, project)) {
      await this.refuseAccess(
        actor,
        project,
        `${DOCUMENT_LABELS[document.type]} ${project.sujet.ref}`,
      );
      throw outOfScope();
    }
    const file = await this.storage.open(document.cleStockage);
    return { fileName: document.nomFichier, size: file.size, stream: file.stream };
  }

  // ---------------------------------------------------------------- Rappel

  /**
   * Rappelle les pièces manquantes à qui doit les déposer (ancien `rappel`) : l'encadrant tant que
   * l'autorisation manque, sinon l'étudiant. Renvoie les identifiants des personnes notifiées.
   */
  async remind(actor: Actor, id: number): Promise<{ recipients: string[] }> {
    const project = await this.load(id);
    const missing = missingOf(project.documents);
    if (missing.length === 0) {
      throw ApiException.fromCatalogue(
        ErrorCode.RESOURCE_CONFLICT,
        undefined,
        'Le dossier est complet : aucun rappel à envoyer.',
      );
    }
    const ref = project.sujet.ref;
    const notice: Notice = missing.includes('AUTORISATION')
      ? {
          personId: project.sujet.teacherId,
          event: 'RAPPEL_PIECE',
          text: `La scolarité attend l'autorisation de soutenance d'un étudiant de votre sujet ${ref}.`,
          link: NOTIFICATION_LINKS.teacherSupervised,
        }
      : {
          personId: project.studentId,
          event: 'RAPPEL_PIECE',
          text: `La scolarité attend ${frenchList(
            missing.map((type) => `votre ${DOCUMENT_IN_SENTENCE[type]}`),
          )} (sujet ${ref}).`,
          link: NOTIFICATION_LINKS.studentProject,
        };
    await this.prisma.$transaction(async (tx) => {
      await this.notifications.send([notice], tx);
      await this.activityLog.write(
        {
          personId: actor.personId,
          category: 'DOCUMENT',
          action: 'Rappel envoyé',
          object: `${ref} · ${project.studentId}`,
          ref,
          detail: missing.map((type) => DOCUMENT_LABELS[type]).join(', '),
        },
        tx,
      );
    });
    return { recipients: [notice.personId] };
  }

  // ---------------------------------------------------------------- Fonctions internes

  private async load(id: number): Promise<LoadedProject> {
    const project = await this.prisma.affectation.findUnique({
      where: { id },
      include: PROJECT_INCLUDE,
    });
    if (!project) throw notFound();
    return project;
  }

  /** Inscrit un accès refusé au journal (ancien `exigerAcces`). */
  private async refuseAccess(actor: Actor, project: ProjectAccess, object?: string): Promise<void> {
    const ref = project.sujet.ref;
    await this.activityLog.write({
      personId: actor.personId,
      category: 'ACCES',
      action: 'Accès refusé',
      object: object ?? `Dossier ${ref}`,
      ref,
    });
    this.logger.warn(`Accès refusé au dossier ${project.id} pour ${actor.personId}`);
  }

  /**
   * Campagne des dépôts : la campagne en cours, à laquelle appartient le dossier (tailles maximales,
   * remplacement des pièces) ; sinon 409 PFE_CAMPAIGN_CLOSED.
   */
  private async uploadCampaign(project: LoadedProject): Promise<Campagne> {
    const campaign = await this.campaigns.findCurrent();
    if (!campaign) {
      throw new ApiException(
        409,
        PFE_ERRORS.CAMPAIGN_CLOSED,
        "Aucune campagne PFE n'est ouverte : les dépôts sont fermés.",
      );
    }
    if (campaign.id !== project.sujet.campagneId) {
      throw new ApiException(
        409,
        PFE_ERRORS.CAMPAIGN_CLOSED,
        'Ce dossier appartient à une campagne terminée : les dépôts sont fermés.',
      );
    }
    return campaign;
  }

  /**
   * Noms des personnes, vus par l'acteur. Un étudiant ne résout que sa propre fiche (`getStudent`) :
   * P2 lui refuse les autres étudiants, qui restent sans nom ; enseignants par `getPeople`.
   * Sert aussi aux soutenances (DefensesService).
   */
  async peopleFor(actor: Actor, ids: string[]): Promise<Map<string, Person | null>> {
    const wanted = [...new Set(ids)];
    const studentCaller = isStudent(actor) && !isTeacher(actor) && !isAdministration(actor);
    if (!studentCaller) {
      return wanted.length > 0 ? this.referentiel.getPeople(wanted) : new Map();
    }
    const others = wanted.filter((id) => !isStudentId(id));
    const [people, self] = await Promise.all([
      others.length > 0
        ? this.referentiel.getPeople(others)
        : Promise.resolve(new Map<string, Person | null>()),
      wanted.includes(actor.personId)
        ? this.referentiel.getStudent(actor.personId)
        : Promise.resolve(null),
    ]);
    if (wanted.includes(actor.personId)) people.set(actor.personId, self);
    return people;
  }

  private async toView(actor: Actor, project: LoadedProject): Promise<ProjectView> {
    const defense = project.soutenance;
    const [people, [subject], rooms] = await Promise.all([
      this.peopleFor(actor, [
        project.studentId,
        ...project.documents.map((document) => document.deposeParId),
        ...(defense?.jury.map((member) => member.teacherId) ?? []),
      ]),
      this.subjects.toSummaries([project.sujet]),
      defense
        ? this.referentiel.getRooms([defense.roomId])
        : Promise.resolve(new Map<string, Room | null>()),
    ]);
    const summary = subject as SubjectSummaryView;
    const documents = [...project.documents].sort(
      (a, b) => DOCUMENT_ORDER[a.type] - DOCUMENT_ORDER[b.type] || b.version - a.version,
    );
    return {
      ...toSummary(project, summary, people),
      documents: documents.map((document) => toDocumentView(document, people)),
      defense: defense
        ? toDefenseView(project, defense, rooms.get(defense.roomId)?.label ?? null, people, actor)
        : null,
    };
  }

  /** Résumés des dossiers d'une liste ; sujets résolus une fois chacun (SubjectsService.toSummaries). */
  private async toSummaries(
    projects: ListedProject[],
    people: Map<string, Person | null>,
  ): Promise<ProjectSummaryView[]> {
    const subjects = [...new Map(projects.map((p) => [p.sujet.id, p.sujet])).values()];
    const summaries = await this.subjects.toSummaries(subjects);
    const summaryOf = new Map(summaries.map((summary) => [summary.ref, summary]));
    return projects.map((project) =>
      toSummary(project, summaryOf.get(project.sujet.ref) as SubjectSummaryView, people),
    );
  }

  private async toDocumentViews(actor: Actor, documents: Document[]): Promise<DocumentView[]> {
    const people = await this.peopleFor(
      actor,
      documents.map((document) => document.deposeParId),
    );
    return documents.map((document) => toDocumentView(document, people));
  }
}

// ------------------------------------------------------------------ Règles

const notFound = () =>
  ApiException.fromCatalogue(ErrorCode.RESOURCE_NOT_FOUND, undefined, NOT_FOUND);

const outOfScope = () => new ApiException(403, PFE_ERRORS.NOT_IN_SCOPE, OUT_OF_SCOPE);

const conflict = (message: string) =>
  ApiException.fromCatalogue(ErrorCode.RESOURCE_CONFLICT, undefined, message);

/** L'étudiant, son encadrant, les membres de son jury et la scolarité (ancien `exigerAcces`). */
function canAccess(actor: Actor, project: ProjectAccess): boolean {
  return (
    isAdministration(actor) ||
    project.studentId === actor.personId ||
    project.sujet.teacherId === actor.personId ||
    Boolean(project.soutenance?.jury.some((member) => member.teacherId === actor.personId))
  );
}

/** Qui dépose quoi (ancien `possibiliteDepot`, première partie) : 422 PFE_DOCUMENT_TYPE_INVALID. */
function requireUploader(actor: Actor, project: LoadedProject, type: TypeDocument): void {
  if (type === 'AUTORISATION') {
    if (project.sujet.teacherId !== actor.personId) {
      throw documentTypeInvalid("Seul l'encadrant dépose l'autorisation de soutenance.");
    }
  } else if (project.studentId !== actor.personId) {
    throw documentTypeInvalid(`Seul l'étudiant dépose son ${DOCUMENT_IN_SENTENCE[type]}.`);
  }
}

/**
 * État du dossier (ancien `possibiliteDepot`, seconde partie) : 409 RESOURCE_CONFLICT. Vérifié avant
 * le stockage, puis de nouveau sous le verrou de l'affectation.
 */
function requireUploadable(
  project: Pick<LoadedProject, 'archiveLe' | 'soutenance'> & {
    documents: { type: TypeDocument }[];
  },
  type: TypeDocument,
  campaign: Campagne,
): void {
  const has = (wanted: TypeDocument) => project.documents.some((d) => d.type === wanted);
  const frozen = project.archiveLe
    ? 'Le dossier est archivé : les pièces ne peuvent plus être remplacées.'
    : project.soutenance
      ? 'La soutenance est programmée : les pièces ne peuvent plus être remplacées.'
      : null;
  if (type === 'AUTORISATION') {
    if (frozen) throw conflict(frozen);
    return;
  }
  if (!has('AUTORISATION')) {
    throw conflict(
      "Vous pourrez déposer cette pièce quand votre encadrant aura déposé l'autorisation de soutenance.",
    );
  }
  if (frozen) throw conflict(frozen);
  if (has(type) && !campaign.remplacementAutorise) {
    throw conflict("Le règlement de la campagne n'autorise pas le remplacement des pièces.");
  }
}

/**
 * Contrôle du fichier avant tout stockage (ancien `controler`) : présent, PDF, sous la taille maximale
 * de la campagne. Les messages ne reprennent pas le nom du fichier envoyé (donnée personnelle possible).
 */
export function checkFile(content: Buffer | undefined, maxSizeMb: number): Buffer {
  if (!content || content.length === 0) {
    throw validationFailed(
      [{ path: 'file', rule: 'REQUIRED', message: FILE_REQUIRED }],
      FILE_REQUIRED,
    );
  }
  if (!isPdf(content)) {
    throw validationFailed([{ path: 'file', rule: 'FORMAT', message: NOT_A_PDF }], NOT_A_PDF);
  }
  if (content.length > maxSizeMb * 1024 * 1024) {
    throw ApiException.fromCatalogue(
      ErrorCode.PAYLOAD_TOO_LARGE,
      { maxSizeMb },
      `Le fichier fait ${readableSize(content.length)}. La taille maximale est de ${maxSizeMb} Mo.`,
    );
  }
  return content;
}

/**
 * Verrou de la ligne de l'affectation jusqu'à la fin de la transaction : premier (et seul) verrou
 * d'un dépôt. L'annulation (tâche 8) prend la même ligne après le sujet et l'étudiant : elle attend un
 * dépôt en cours (puis voit la pièce : 409), ou le dépôt l'attend (puis ne trouve plus le dossier : 404).
 * Les soutenances (programmation, déplacement, annulation, rapport, archivage) prennent la même ligne,
 * avant le verrou du planning (ordre R36). Dossier inconnu : 404.
 */
export async function lockProject(tx: PfeDb, id: number): Promise<void> {
  const rows = await tx.$queryRaw<{ id: number }[]>`
    SELECT id FROM "pfe"."affectations" WHERE id = ${id} FOR UPDATE`;
  if (rows.length === 0) throw notFound();
}

/** Avis d'un dépôt (ancien `deposer`), sans nom de personne. */
function uploadNotice(project: LoadedProject, type: TypeDocument, replaced: boolean): Notice {
  const ref = project.sujet.ref;
  if (type === 'AUTORISATION') {
    return {
      personId: project.studentId,
      event: 'AUTORISATION_DEPOSEE',
      text:
        `Votre encadrant a déposé votre autorisation de soutenance (sujet ${ref}). ` +
        'Vous pouvez déposer votre mémoire final et le rapport de plagiat.',
      link: NOTIFICATION_LINKS.studentProject,
    };
  }
  return {
    personId: project.sujet.teacherId,
    event: 'PIECE_DEPOSEE',
    text: `Un étudiant de votre sujet ${ref} a ${replaced ? 'remplacé' : 'déposé'} son ${DOCUMENT_IN_SENTENCE[type]}.`,
    link: NOTIFICATION_LINKS.teacherSupervised,
  };
}

/** Pièces obligatoires sans aucune version déposée. */
function missingOf(documents: { type: TypeDocument }[]): TypeDocument[] {
  return REQUIRED_DOCUMENTS.filter((type) => !documents.some((d) => d.type === type));
}

/** Filtres du suivi (ancien FILTRES) : « complets » = à programmer (sans soutenance). */
function matchesFilter(project: ListedProject, filter: ProjectFilter): boolean {
  const complete = missingOf(project.documents).length === 0;
  switch (filter) {
    case 'complete':
      return complete && project.soutenance === null;
    case 'incomplete':
      return !complete;
    case 'scheduled':
      return project.soutenance !== null;
    default:
      return true;
  }
}

/** Recherche : nom et prénom (dans les deux ordres, sans accents), début du matricule ou de l'identifiant, cote. */
function matchesSearch(project: ListedProject, student: Student | null, search: string): boolean {
  const names = student
    ? [`${student.firstName} ${student.lastName}`, `${student.lastName} ${student.firstName}`]
    : [];
  return (
    names.some((name) => normalizeText(name).includes(search)) ||
    (student?.registrationNumber.toLowerCase().startsWith(search) ?? false) ||
    project.studentId.startsWith(search) ||
    normalizeText(project.sujet.ref).includes(search)
  );
}

/** Par nom puis prénom de l'étudiant ; noms inconnus ensuite, par identifiant. */
function byStudentName(people: Map<string, Person | null>) {
  return (a: { studentId: string }, b: { studentId: string }): number => {
    const left = people.get(a.studentId) ?? null;
    const right = people.get(b.studentId) ?? null;
    return (
      Number(left === null) - Number(right === null) ||
      collator.compare(left?.lastName ?? '', right?.lastName ?? '') ||
      collator.compare(left?.firstName ?? '', right?.firstName ?? '') ||
      a.studentId.localeCompare(b.studentId)
    );
  };
}

// ------------------------------------------------------------------ Vues

function toSummary(
  project: Pick<LoadedProject, 'id' | 'studentId'> & {
    documents: { type: TypeDocument }[];
    soutenance: { ref: string } | null;
  },
  subject: SubjectSummaryView,
  people: Map<string, Person | null>,
): ProjectSummaryView {
  const missing = missingOf(project.documents);
  return {
    id: project.id,
    student: personView(project.studentId, people.get(project.studentId)),
    subject,
    supervisor: subject.supervisor,
    complete: missing.length === 0,
    missingDocuments: missing.map((type) => DOCUMENT_TYPE[type]),
    defenseRef: project.soutenance?.ref ?? null,
  };
}

function toDocumentView(document: Document, people: Map<string, Person | null>): DocumentView {
  return {
    id: document.id,
    type: DOCUMENT_TYPE[document.type],
    version: document.version,
    fileName: document.nomFichier,
    size: document.taille,
    uploadedAt: document.deposeLe.toISOString(),
    uploadedBy: personView(document.deposeParId, people.get(document.deposeParId)),
  };
}

/**
 * Soutenance vue depuis le dossier (ancien `versSoutenanceCourte`) : « archivée » dès l'archivage du
 * dossier, « rapport déposé », sinon « programmée » ; jury dans l'ordre président, examinateur, encadrant.
 */
export function toDefenseView(
  project: { id: number; archiveLe: Date | null },
  defense: Soutenance & { jury: JuryMembre[] },
  roomLabel: string | null,
  people: Map<string, Person | null>,
  actor: Actor,
): DefenseView {
  const jury = [...defense.jury].sort((a, b) => JURY_ORDER[a.role] - JURY_ORDER[b.role]);
  const mine = jury.find((member) => member.teacherId === actor.personId);
  return {
    ref: defense.ref,
    status: project.archiveLe
      ? 'archived'
      : defense.statut === 'RAPPORT_DEPOSE'
        ? 'report-filed'
        : 'scheduled',
    projectId: project.id,
    start: defense.debut.toISOString(),
    end: defense.fin.toISOString(),
    room: { id: defense.roomId, label: roomLabel },
    jury: jury.map((member) => ({
      ...personView(member.teacherId, people.get(member.teacherId)),
      role: JURY_ROLES[member.role],
    })),
    myRole: mine ? JURY_ROLES[mine.role] : null,
    decision: defense.decision ? JURY_DECISIONS[defense.decision] : null,
    grade: defense.note ? defense.note.toNumber() : null,
    remarks: defense.observations,
  };
}
