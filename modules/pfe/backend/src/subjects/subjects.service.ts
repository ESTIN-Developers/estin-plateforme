import { Inject, Injectable } from '@nestjs/common';
import { ErrorCode, type FieldError } from '@estin/shell-errors';
import { ApiException } from '@estin/shell-nest';
import {
  ActivityLogService,
  type ActivityEntryView,
  type PfeDb,
} from '../activity-log/activity-log.service.js';
import { CampaignsService, type CampaignPhases } from '../campaigns/campaigns.service.js';
import { isAdministration, isStudent, isTeacher, type Actor } from '../common/current-actor.js';
import { dayOf, readableDate, toDateColumn } from '../common/dates.js';
import {
  ENROLMENT_UNVERIFIED,
  NOT_FINAL_YEAR,
  pfeEnrolment,
  type PfeEnrolment,
} from '../common/enrolment.js';
import { PFE_ERRORS } from '../common/pfe-errors.js';
import { escapeLike, normalizeText, plural } from '../common/text.js';
import { validationFailed } from '../common/validation.js';
import { PfePrismaService } from '../database/pfe-prisma.service.js';
import type { Campagne, Candidature, Prisma, StatutSujet } from '../generated/prisma/client.js';
import { NOTIFICATION_LINKS } from '../notifications/notification-links.js';
import { NotificationsService, type Notice } from '../notifications/notifications.service.js';
import { ReferentielClient, type Person } from '../referentiel/referentiel.client.js';
import type {
  CatalogQuery,
  ChangeRequestInput,
  CheckView,
  EligibilityView,
  RejectionInput,
  ReviewQuery,
  ReviewTab,
  SubjectInput,
  SubjectPage,
  SubjectStatus,
  SubjectSummaryView,
  SubjectView,
} from './subjects.dto.js';

/** Statut en base → statut du contrat. */
export const SUBJECT_STATUSES: Record<StatutSujet, SubjectStatus> = {
  BROUILLON: 'draft',
  SOUMIS: 'submitted',
  EN_VERIFICATION: 'in-review',
  A_MODIFIER: 'changes-requested',
  VALIDE: 'validated',
  REFUSE: 'rejected',
  CLOTURE: 'closed',
};

/** Libellés des statuts dans les messages (ancien `LIBELLE_STATUT`). */
const STATUS_LABELS: Record<StatutSujet, string> = {
  BROUILLON: 'brouillon',
  SOUMIS: 'soumis',
  EN_VERIFICATION: 'en vérification',
  A_MODIFIER: 'à modifier',
  VALIDE: 'validé',
  REFUSE: 'refusé',
  CLOTURE: 'clôturé',
};

const TAB_STATUSES: Record<ReviewTab, StatutSujet[]> = {
  'to-review': ['SOUMIS', 'EN_VERIFICATION'],
  'changes-requested': ['A_MODIFIER'],
  validated: ['VALIDE', 'CLOTURE'],
  rejected: ['REFUSE'],
};

/** Sujets publiés au catalogue. */
const PUBLISHED: StatutSujet[] = ['VALIDE', 'CLOTURE'];
/** Sujets que l'enseignant peut encore modifier. */
const EDITABLE: StatutSujet[] = ['BROUILLON', 'A_MODIFIER'];
/** Sujets sur lesquels la scolarité peut se prononcer. */
const UNDER_REVIEW: StatutSujet[] = ['SOUMIS', 'EN_VERIFICATION'];

const PROBLEM_STATEMENT_MIN = 200;
/** Seuil de l'indice de Jaccard au-delà duquel deux titres sont « proches ». */
const SIMILARITY_THRESHOLD = 0.4;
/** Espace de verrous consultatifs : sérialise les propositions d'un même enseignant (quota). */
const TEACHER_PROPOSALS_LOCK = 1002;

/** Lecture d'un sujet avec le nombre d'étudiants affectés (places restantes) ; reprise par les candidatures. */
export const SUBJECT_INCLUDE = {
  _count: { select: { affectations: true } },
} satisfies Prisma.SujetInclude;

/** Sujet lu en base, avec le nombre d'étudiants affectés. */
export type LoadedSubject = Prisma.SujetGetPayload<{ include: typeof SUBJECT_INCLUDE }>;

/** Contenu d'un sujet, champs non renseignés en texte vide (colonnes NOT NULL). */
interface SubjectFields {
  title: string;
  domain: string;
  description: string;
  problemStatement: string;
  expectedResults: string[];
  technologies: string[];
  skills: string;
  conditions: string;
  capacity: number;
}

/** Raison pour laquelle un étudiant ne peut pas candidater, avec l'erreur à lever à l'envoi. */
export interface ApplicationBlocker {
  status: number;
  code: string;
  message: string;
}

/**
 * Ce qui empêche un étudiant de candidater, quel que soit le sujet, dans cet ordre : inscription au
 * PFE (R46 : 503 si le référentiel ne répond pas, 403 hors de la dernière année), phase des
 * candidatures (409), affectation (409, `assignedSubjectRef`). Règle unique, lue par l'éligibilité
 * à un sujet et l'envoi d'une candidature (`applicationBlockers`) comme par `canApply` du tableau de
 * bord de l'étudiant (N-4).
 */
export function studentBlockers(
  campaign: Campagne,
  phases: CampaignPhases,
  enrolment: PfeEnrolment['status'],
  assignedSubjectRef: string | null,
): ApplicationBlocker[] {
  const blockers: ApplicationBlocker[] = [];
  if (enrolment === 'unreachable') {
    blockers.push({
      status: 503,
      code: ErrorCode.SERVICE_UNAVAILABLE,
      message: ENROLMENT_UNVERIFIED,
    });
  } else if (enrolment === 'not-final-year') {
    blockers.push({ status: 403, code: PFE_ERRORS.NOT_IN_SCOPE, message: NOT_FINAL_YEAR });
  }
  if (!phases.applicationsOpen) {
    blockers.push({
      status: 409,
      code: PFE_ERRORS.CAMPAIGN_CLOSED,
      message: phases.applicationsClosed
        ? `Les candidatures sont closes depuis le ${readableDate(campaign.clotureCandidatures)}.`
        : `Les candidatures ouvriront le ${readableDate(campaign.ouvertureCandidatures)}.`,
    });
  }
  if (assignedSubjectRef !== null) {
    blockers.push({
      status: 409,
      code: PFE_ERRORS.ALREADY_ASSIGNED,
      message: `Vous êtes déjà affecté au sujet ${assignedSubjectRef} : les candidatures sont fermées pour vous.`,
    });
  }
  return blockers;
}

const NOT_FOUND = "Ce sujet n'existe pas.";
const NO_CAMPAIGN_FOR_PROPOSALS =
  "Aucune campagne PFE n'est ouverte : les propositions de sujets sont fermées.";

/** Part de mots significatifs (plus de 3 lettres) communs à deux titres (indice de Jaccard). */
export function titleSimilarity(a: string, b: string): number {
  const words = (title: string) =>
    new Set(
      normalizeText(title)
        .split(/[^a-z0-9]+/)
        .filter((word) => word.length > 3),
    );
  const left = words(a);
  const right = words(b);
  if (left.size === 0 || right.size === 0) return 0;
  const shared = [...left].filter((word) => right.has(word)).length;
  return shared / (left.size + right.size - shared);
}

/** Texte de recherche du catalogue : titre, domaine et technologies (jamais le nom de l'encadrant). */
export function searchText(fields: Pick<SubjectFields, 'title' | 'domain' | 'technologies'>) {
  return normalizeText(
    [fields.title, fields.domain, ...fields.technologies].filter(Boolean).join(' '),
  );
}

/**
 * Sujets de PFE : proposition par l'enseignant, vérification par la scolarité, publication au
 * catalogue, clôture. Reprend code:apps/api/src/modules/sujet/sujet.service.ts, ainsi que `cloturer`
 * et `eligibilite`/`verifierPostulable` de code:apps/api/src/modules/candidature/candidature.service.ts.
 *
 * Données : identifiants seulement (`teacherId` = `ens-…`) ; le nom de l'encadrant est lu dans le
 * référentiel à l'affichage (null si inconnu ou injoignable) et n'entre jamais dans `recherche`.
 * Colonnes NOT NULL d'un brouillon : texte vide en base ↔ `null` dans les réponses ; domaine par
 * défaut : texte vide (l'ancien domaine de l'enseignant n'existe plus) ; capacité par défaut : 1.
 */
@Injectable()
export class SubjectsService {
  constructor(
    @Inject(PfePrismaService) private readonly prisma: PfePrismaService,
    @Inject(CampaignsService) private readonly campaigns: CampaignsService,
    @Inject(ActivityLogService) private readonly activityLog: ActivityLogService,
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
    @Inject(ReferentielClient) private readonly referentiel: ReferentielClient,
  ) {}

  // ---------------------------------------------------------------- Lecture

  /** Catalogue : sujets validés (et clôturés) de la campagne en cours, recherche et filtres. */
  async listCatalog(actor: Actor, query: CatalogQuery): Promise<SubjectPage> {
    const campaign = await this.campaigns.findCurrent();
    if (!campaign || !this.seesCatalog(actor, campaign)) return emptyPage(query);

    const where: Prisma.SujetWhereInput = {
      campagneId: campaign.id,
      statut: query.availability === 'open' ? 'VALIDE' : { in: PUBLISHED },
    };
    if (query.domain) where.domaine = query.domain;
    const search = normalizeText(query.q ?? '');
    if (search !== '') {
      const supervisors = await this.supervisorsNamed(where, search);
      where.OR = [
        { recherche: { contains: escapeLike(search) } },
        ...(supervisors.length > 0 ? [{ teacherId: { in: supervisors } }] : []),
      ];
    }
    return this.page(where, [{ statut: 'asc' }, { ref: 'asc' }], query);
  }

  async listCatalogDomains(actor: Actor): Promise<{ data: string[] }> {
    const campaign = await this.campaigns.findCurrent();
    if (!campaign || !this.seesCatalog(actor, campaign)) return { data: [] };
    const rows = await this.prisma.sujet.findMany({
      where: { campagneId: campaign.id, statut: { in: PUBLISHED }, domaine: { not: '' } },
      distinct: ['domaine'],
      select: { domaine: true },
      orderBy: { domaine: 'asc' },
    });
    return { data: rows.map((row) => row.domaine) };
  }

  /** Sujets de l'enseignant connecté dans la campagne en cours, toutes étapes confondues. */
  async listMine(actor: Actor): Promise<{ data: SubjectSummaryView[] }> {
    const campaign = await this.campaigns.findCurrent();
    if (!campaign) return { data: [] };
    const subjects = await this.prisma.sujet.findMany({
      where: { teacherId: actor.personId, campagneId: campaign.id },
      include: SUBJECT_INCLUDE,
      orderBy: { ref: 'asc' },
    });
    return { data: await this.toSummaries(subjects) };
  }

  /** Onglets de vérification de la scolarité (ancien `listerAdmin`). */
  async listForReview(query: ReviewQuery): Promise<SubjectPage> {
    const campaign = await this.campaigns.findCurrent();
    if (!campaign) return emptyPage(query);
    return this.page(
      { campagneId: campaign.id, statut: { in: TAB_STATUSES[query.tab] } },
      query.tab === 'to-review' ? [{ soumisLe: 'asc' }, { ref: 'asc' }] : [{ ref: 'asc' }],
      query,
    );
  }

  /** Fiche du sujet ; 404 si l'acteur ne peut pas le voir (ancien `estVisible`). */
  async get(actor: Actor, ref: string): Promise<SubjectView> {
    const subject = await this.load(ref);
    if (!(await this.isVisible(actor, subject))) throw notFound();
    return this.toView(subject);
  }

  /** Contrôles affichés à la scolarité avant sa décision (ancien `verifications`). */
  async listChecks(ref: string): Promise<{ data: CheckView[] }> {
    const subject = await this.load(ref);
    const campaign = await this.prisma.campagne.findUniqueOrThrow({
      where: { id: subject.campagneId },
    });
    const [teachers, others, proposed] = await Promise.all([
      this.referentiel.getTeachers([subject.teacherId]),
      this.prisma.sujet.findMany({
        where: {
          campagneId: subject.campagneId,
          id: { not: subject.id },
          statut: { in: ['SOUMIS', 'EN_VERIFICATION', 'VALIDE', 'CLOTURE'] },
        },
        select: { ref: true, titre: true },
        orderBy: { ref: 'asc' },
      }),
      this.prisma.sujet.count({
        where: {
          campagneId: subject.campagneId,
          teacherId: subject.teacherId,
          statut: { notIn: ['BROUILLON', 'REFUSE'] },
        },
      }),
    ]);

    const domain = subject.domaine || null;
    const teacher = teachers.get(subject.teacherId) ?? null;
    let domainCheck: CheckView;
    if (!teacher) {
      domainCheck = {
        code: 'SUPERVISOR_DOMAIN',
        ok: false,
        message:
          "Domaines de l'encadrant inconnus : le référentiel ne répond pas ou ne connaît pas l'enseignant.",
        detail: { domain, supervisorDomains: null },
      };
    } else {
      const covered =
        domain !== null &&
        teacher.domains.some((known) => normalizeText(known) === normalizeText(domain));
      domainCheck = {
        code: 'SUPERVISOR_DOMAIN',
        ok: covered,
        message: covered
          ? "Domaine couvert par l'encadrant."
          : domain === null
            ? "Le domaine du sujet n'est pas renseigné."
            : `Le domaine « ${domain} » ne figure pas parmi ceux de l'encadrant (${
                teacher.domains.join(', ') || 'aucun domaine déclaré'
              }).`,
        detail: { domain, supervisorDomains: teacher.domains },
      };
    }

    const max = campaign.maxSujetsParEnseignant;
    const similar = others.filter(
      (other) => titleSimilarity(other.titre, subject.titre) >= SIMILARITY_THRESHOLD,
    );
    return {
      data: [
        domainCheck,
        {
          code: 'TEACHER_QUOTA',
          ok: proposed <= max,
          message: `L'encadrant propose ${plural(proposed, 'sujet')} sur ${max} possibles.`,
          detail: { count: proposed, max },
        },
        {
          code: 'SIMILAR_TITLES',
          ok: similar.length === 0,
          message:
            similar.length === 0
              ? 'Aucun sujet proche parmi ceux de la campagne.'
              : `Sujet proche : ${similar.map((s) => `${s.ref} « ${s.titre} »`).join(', ')}`,
          detail: { similar: similar.map((s) => ({ ref: s.ref, title: s.titre })) },
        },
      ],
    };
  }

  /** Historique : l'encadrant du sujet et la scolarité (ancien `historique`). */
  async history(actor: Actor, ref: string): Promise<{ data: ActivityEntryView[] }> {
    const subject = await this.load(ref);
    await this.requireSupervisorOrAdministration(
      actor,
      subject,
      "Seuls l'encadrant du sujet et la scolarité consultent son historique.",
    );
    return { data: await this.activityLog.historyOf(subject.ref) };
  }

  /**
   * L'étudiant connecté peut-il candidater à ce sujet, et sinon pourquoi (ancien `eligibilite`).
   * Référentiel injoignable : une raison (inscription non vérifiée), jamais une erreur.
   */
  async eligibility(actor: Actor, ref: string): Promise<EligibilityView> {
    const [campaign, enrolment] = await Promise.all([
      this.campaigns.current(),
      this.enrolment(actor.personId),
    ]);
    const { blockers } = await this.applicationBlockers(
      this.prisma,
      campaign,
      actor.personId,
      ref,
      enrolment.status,
    );
    return { eligible: blockers.length === 0, reasons: blockers.map((b) => b.message) };
  }

  /**
   * L'étudiant peut-il candidater dans `campaign`, quel que soit le sujet (`canApply` du tableau de
   * bord, N-4) : mêmes règles que l'éligibilité (`studentBlockers`) — dernière année (R46), non
   * affecté, candidatures ouvertes. Référentiel injoignable : non (l'inscription n'est pas vérifiée).
   */
  async canApply(campaign: Campagne, studentId: string): Promise<boolean> {
    const [enrolment, assignedSubjectRef] = await Promise.all([
      this.enrolment(studentId),
      this.assignedSubjectRef(this.prisma, studentId),
    ]);
    const phases = this.campaigns.phases(campaign);
    return studentBlockers(campaign, phases, enrolment.status, assignedSubjectRef).length === 0;
  }

  /** Cote du sujet auquel l'étudiant est affecté (une affectation par étudiant), sinon `null`. */
  private async assignedSubjectRef(db: PfeDb, studentId: string): Promise<string | null> {
    const assignment = await db.affectation.findUnique({
      where: { studentId },
      select: { sujet: { select: { ref: true } } },
    });
    return assignment?.sujet.ref ?? null;
  }

  /**
   * Inscription de l'étudiant au PFE (R46) : sa fiche et l'année universitaire en cours, lues en
   * parallèle dans le référentiel (avec le jeton de l'appelant : un étudiant lit sa propre fiche).
   * Ne lève jamais : P2 injoignable donne `unreachable`.
   */
  async enrolment(studentId: string): Promise<PfeEnrolment> {
    const [student, currentYear] = await Promise.all([
      this.referentiel.findStudent(studentId),
      this.referentiel.findCurrentAcademicYear(),
    ]);
    return pfeEnrolment(student, currentYear);
  }

  // ---------------------------------------------------------------- Proposition (enseignant)

  async create(actor: Actor, input: SubjectInput): Promise<SubjectView> {
    const campaign = await this.campaigns.findCurrent();
    if (!campaign) {
      throw new ApiException(409, PFE_ERRORS.CAMPAIGN_CLOSED, NO_CAMPAIGN_FOR_PROPOSALS);
    }
    const fields = mergeFields(EMPTY_FIELDS, input);
    const submit = input.submit === true;

    const ref = await this.prisma.$transaction(async (tx) => {
      // Quota : une proposition à la fois par enseignant.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${TEACHER_PROPOSALS_LOCK}::int, hashtext(${actor.personId}::text))`;
      const proposed = await tx.sujet.count({
        where: { teacherId: actor.personId, campagneId: campaign.id, statut: { not: 'REFUSE' } },
      });
      const max = campaign.maxSujetsParEnseignant;
      if (proposed >= max) {
        throw new ApiException(
          422,
          PFE_ERRORS.SUBJECT_LIMIT_REACHED,
          `Vous proposez déjà ${plural(proposed, 'sujet')}, le maximum fixé par l'école est ${max}.`,
          { count: proposed, max },
        );
      }
      this.checkFields(fields, campaign, submit);
      if (submit) this.checkProposalsOpen(campaign);

      const [next] = await tx.$queryRaw<{ id: bigint }[]>`
        SELECT nextval(pg_get_serial_sequence('pfe.sujets', 'id')) AS id`;
      const id = Number(next?.id);
      const ref = `PFE-${campaign.annee.slice(-4)}-${String(id).padStart(3, '0')}`;
      await tx.sujet.create({
        data: {
          id,
          ref,
          campagneId: campaign.id,
          teacherId: actor.personId,
          ...toColumns(fields),
          statut: submit ? 'SOUMIS' : 'BROUILLON',
          soumisLe: submit ? new Date() : null,
        },
      });
      if (submit) await this.logSubmission(tx, actor, ref, fields.title, false);
      return ref;
    });
    return this.get(actor, ref);
  }

  /** Modifier un brouillon ou un sujet à modifier, et le soumettre si `submit` (ancien `modifier`). */
  async update(actor: Actor, ref: string, input: SubjectInput): Promise<SubjectView> {
    const subject = await this.loadOwn(actor, ref);
    if (!EDITABLE.includes(subject.statut)) {
      throw notEditable(
        `Le sujet est ${STATUS_LABELS[subject.statut]} : il ne peut plus être modifié.`,
      );
    }
    const campaign = await this.prisma.campagne.findUniqueOrThrow({
      where: { id: subject.campagneId },
    });
    if (!campaign.active) {
      throw new ApiException(
        409,
        PFE_ERRORS.CAMPAIGN_CLOSED,
        `La campagne ${campaign.annee} est close : ses sujets ne se modifient plus.`,
      );
    }
    const fields = mergeFields(fieldsOf(subject), input);
    const submit = input.submit === true;
    this.checkFields(fields, campaign, submit);
    if (submit) this.checkResubmissionDelay(subject, campaign);

    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.sujet.updateMany({
        where: { id: subject.id, statut: subject.statut },
        data: {
          ...toColumns(fields),
          ...(submit ? { statut: 'SOUMIS' as const, soumisLe: new Date() } : {}),
        },
      });
      if (count === 0) throw changedMeanwhile();
      if (submit) {
        await this.logSubmission(tx, actor, ref, fields.title, subject.statut === 'A_MODIFIER');
      }
    });
    return this.get(actor, ref);
  }

  /** Transmettre le sujet à la scolarité (ancien `soumettre`). */
  submit(actor: Actor, ref: string): Promise<SubjectView> {
    return this.update(actor, ref, { submit: true });
  }

  /** Supprimer un brouillon (ancien `supprimer`). */
  async remove(actor: Actor, ref: string): Promise<void> {
    const subject = await this.loadOwn(actor, ref);
    const notDraft = () =>
      notEditable(
        'Seul un brouillon peut être supprimé. Un sujet soumis reste dans le dossier de la campagne.',
      );
    if (subject.statut !== 'BROUILLON') throw notDraft();
    const { count } = await this.prisma.sujet.deleteMany({
      where: { id: subject.id, statut: 'BROUILLON' },
    });
    if (count === 0) throw notDraft();
  }

  // ---------------------------------------------------------------- Décisions (scolarité)

  async startReview(actor: Actor, ref: string): Promise<SubjectView> {
    return this.decide(actor, ref, ['SOUMIS'], { statut: 'EN_VERIFICATION' }, () => ({
      action: 'Passé en vérification',
    }));
  }

  async validate(actor: Actor, ref: string): Promise<SubjectView> {
    return this.decide(
      actor,
      ref,
      UNDER_REVIEW,
      {
        statut: 'VALIDE',
        decideLe: new Date(),
        remarque: null,
        modifierAvant: null,
        motifRefus: null,
      },
      (subject) => ({
        action: 'Sujet validé',
        detail: 'Publié aux étudiants',
        notice: {
          personId: subject.teacherId,
          event: 'SUJET_DECISION',
          text: `Votre sujet ${subject.ref} est validé et publié aux étudiants.`,
          link: NOTIFICATION_LINKS.teacherSubject(subject.ref),
        },
      }),
    );
  }

  async requestChanges(actor: Actor, ref: string, input: ChangeRequestInput): Promise<SubjectView> {
    return this.decide(
      actor,
      ref,
      UNDER_REVIEW,
      { statut: 'A_MODIFIER', remarque: input.remark, modifierAvant: toDateColumn(input.dueDate) },
      (subject) => ({
        action: 'Modifications demandées',
        detail: input.remark.slice(0, 200),
        notice: {
          personId: subject.teacherId,
          event: 'SUJET_DECISION',
          text:
            `La scolarité demande des modifications sur le sujet ${subject.ref}, ` +
            `à resoumettre avant le ${readableDate(toDateColumn(input.dueDate))}.`,
          link: NOTIFICATION_LINKS.teacherSubject(subject.ref),
        },
      }),
      () => {
        if (input.dueDate < this.campaigns.today()) {
          throw validationFailed(
            [{ path: 'dueDate', rule: 'NOT_IN_PAST', message: 'Choisissez une date à venir.' }],
            'La date limite ne peut pas être passée.',
          );
        }
      },
    );
  }

  async reject(actor: Actor, ref: string, input: RejectionInput): Promise<SubjectView> {
    return this.decide(
      actor,
      ref,
      UNDER_REVIEW,
      { statut: 'REFUSE', motifRefus: input.reason, decideLe: new Date() },
      (subject) => ({
        action: 'Sujet refusé',
        detail: input.reason.slice(0, 200),
        notice: {
          personId: subject.teacherId,
          event: 'SUJET_DECISION',
          text: `Votre sujet ${subject.ref} est refusé. Motif : ${input.reason}`,
          link: NOTIFICATION_LINKS.teacherSubject(subject.ref),
        },
      }),
    );
  }

  /**
   * Clôture manuelle : plus aucune candidature, celles en attente sont refusées (ancien
   * `CandidatureService.cloturer`). L'encadrant du sujet ou la scolarité.
   */
  async close(actor: Actor, ref: string): Promise<void> {
    const subject = await this.load(ref);
    await this.requireSupervisorOrAdministration(
      actor,
      subject,
      "Seuls l'encadrant du sujet et la scolarité peuvent le clôturer.",
    );
    const notOpen = () => notEditable('Seul un sujet validé et ouvert peut être clôturé.');
    if (subject.statut !== 'VALIDE') throw notOpen();

    await this.prisma.$transaction(async (tx) => {
      await this.lockForUpdate(tx, subject.id);
      const { count } = await tx.sujet.updateMany({
        where: { id: subject.id, statut: 'VALIDE' },
        data: { statut: 'CLOTURE' },
      });
      if (count === 0) throw notOpen();
      const pending = await tx.candidature.findMany({
        where: { sujetId: subject.id, statut: 'EN_ATTENTE' },
        select: { id: true, studentId: true },
      });
      await tx.candidature.updateMany({
        where: { id: { in: pending.map((application) => application.id) } },
        data: { statut: 'REFUSEE', motif: 'Le sujet a été clôturé', decideeLe: new Date() },
      });
      await this.activityLog.write(
        {
          personId: actor.personId,
          category: 'SUJET',
          action: 'Sujet clôturé',
          object: subject.ref,
          ref: subject.ref,
        },
        tx,
      );
      await this.notifications.send(
        pending.map((application) => ({
          personId: application.studentId,
          event: 'CANDIDATURE_DECISION',
          text: `Le sujet ${subject.ref} est clôturé : votre candidature n'a pas été retenue.`,
          link: NOTIFICATION_LINKS.studentApplications,
        })),
        tx,
      );
    });
  }

  // ---------------------------------------------------------------- Services aux autres domaines

  /** Sujet par sa cote ; 404 s'il n'existe pas (ancien `charger`). */
  async load(ref: string, db: PfeDb = this.prisma): Promise<LoadedSubject> {
    const subject = await db.sujet.findUnique({ where: { ref }, include: SUBJECT_INCLUDE });
    if (!subject) throw notFound();
    return subject;
  }

  /** Verrouille la ligne du sujet jusqu'à la fin de la transaction (places, statut). */
  async lockForUpdate(tx: PfeDb, subjectId: number): Promise<void> {
    await tx.$executeRaw`SELECT id FROM "pfe"."sujets" WHERE id = ${subjectId} FOR UPDATE`;
  }

  /** Comme `load`, ligne verrouillée jusqu'à la fin de la transaction `tx`, puis relue sous verrou. */
  async loadForUpdate(tx: PfeDb, ref: string): Promise<LoadedSubject> {
    await tx.$executeRaw`SELECT id FROM "pfe"."sujets" WHERE ref = ${ref} FOR UPDATE`;
    return this.load(ref, tx);
  }

  /**
   * Raisons pour lesquelles un étudiant ne peut pas candidater au sujet `ref` (ancien
   * `verifierPostulable`), dans l'ordre de l'ancienne application, chacune avec l'erreur à lever à
   * l'envoi d'une candidature ; le sujet tel que lu ici, et la candidature existante de l'étudiant
   * à ce sujet (une candidature retirée se réutilise). En tête, l'inscription (R46, `enrolment`, lue
   * par l'appelant AVANT toute transaction : aucun appel au référentiel sous verrou) : étudiant qui
   * n'est pas de dernière année → 403 PFE_NOT_IN_SCOPE ; référentiel injoignable → 503.
   *
   * Le sujet est toujours relu par `db` (jamais pris d'une lecture antérieure) : dans une transaction
   * (`db` ≠ client du module, par exemple l'envoi d'une candidature), sa ligne est d'abord verrouillée
   * (`FOR UPDATE`), si bien qu'une clôture ou une affectation concurrente est vue avant la décision.
   * 404 si le sujet n'existe pas, n'est pas publié (ni validé ni clôturé), n'est pas de `campaign`,
   * ou avant la publication des sujets (LOG-4 : même visibilité que la fiche pour un étudiant).
   */
  async applicationBlockers(
    db: PfeDb,
    campaign: Campagne,
    studentId: string,
    ref: string,
    enrolment: PfeEnrolment['status'],
  ): Promise<{
    subject: LoadedSubject;
    blockers: ApplicationBlocker[];
    existing: Candidature | null;
  }> {
    const subject =
      db === this.prisma ? await this.load(ref, db) : await this.loadForUpdate(db, ref);
    const phases = this.campaigns.phases(campaign);
    if (
      !PUBLISHED.includes(subject.statut) ||
      subject.campagneId !== campaign.id ||
      !phases.subjectsPublished
    ) {
      throw notFound();
    }
    const [assignedSubjectRef, existing, pending] = await Promise.all([
      this.assignedSubjectRef(db, studentId),
      db.candidature.findUnique({
        where: { sujetId_studentId: { sujetId: subject.id, studentId } },
      }),
      db.candidature.count({ where: { studentId, statut: 'EN_ATTENTE' } }),
    ]);
    // Raisons propres à l'étudiant d'abord (`studentBlockers`), puis celles du sujet.
    const blockers = studentBlockers(campaign, phases, enrolment, assignedSubjectRef);
    if (subject.statut === 'CLOTURE' || subject._count.affectations >= subject.capacite) {
      blockers.push({
        status: 409,
        code: ErrorCode.RESOURCE_CONFLICT,
        message: `Le sujet ${subject.ref} est complet ou clôturé.`,
      });
    }
    if (existing?.statut === 'EN_ATTENTE') {
      blockers.push({
        status: 409,
        code: ErrorCode.RESOURCE_CONFLICT,
        message:
          "Votre candidature à ce sujet est déjà enregistrée et attend la décision de l'encadrant.",
      });
    } else {
      if (existing?.statut === 'REFUSEE' || existing?.statut === 'ACCEPTEE') {
        blockers.push({
          status: 409,
          code: ErrorCode.RESOURCE_CONFLICT,
          message: "L'encadrant a déjà répondu à votre candidature à ce sujet.",
        });
      }
      if (pending >= campaign.maxCandidatures) {
        blockers.push({
          status: 422,
          code: PFE_ERRORS.APPLICATION_LIMIT_REACHED,
          message: `Vous avez déjà ${plural(pending, 'candidature')} en attente, le maximum fixé par l'école. Retirez-en une pour candidater ici.`,
        });
      }
    }
    return { subject, blockers, existing };
  }

  // ---------------------------------------------------------------- Règles

  /** Visibilité d'un sujet (ancien `estVisible`) ; les droits d'une personne à plusieurs rôles s'additionnent. */
  private async isVisible(actor: Actor, subject: LoadedSubject): Promise<boolean> {
    if (isAdministration(actor) || subject.teacherId === actor.personId) return true;
    if (!PUBLISHED.includes(subject.statut)) return false;
    if (isTeacher(actor)) return true;
    if (!isStudent(actor)) return false;
    const campaign = await this.campaigns.findCurrent();
    return campaign !== null && this.campaigns.phases(campaign).subjectsPublished;
  }

  /** Catalogue visible : toujours pour les enseignants et la scolarité ; après publication pour un étudiant. */
  private seesCatalog(actor: Actor, campaign: Campagne): boolean {
    return (
      isTeacher(actor) ||
      isAdministration(actor) ||
      this.campaigns.phases(campaign).subjectsPublished
    );
  }

  /** Encadrant du sujet ou scolarité ; sinon 403 (sujet visible) ou 404 (sujet caché à l'acteur). */
  private async requireSupervisorOrAdministration(
    actor: Actor,
    subject: LoadedSubject,
    message: string,
  ): Promise<void> {
    if (isAdministration(actor) || subject.teacherId === actor.personId) return;
    if (!(await this.isVisible(actor, subject))) throw notFound();
    throw new ApiException(403, PFE_ERRORS.NOT_IN_SCOPE, message);
  }

  /** Sujet de l'enseignant connecté ; 404 pour celui d'un autre (ancien `chargerMien`). */
  private async loadOwn(actor: Actor, ref: string): Promise<LoadedSubject> {
    const subject = await this.load(ref);
    if (subject.teacherId !== actor.personId) throw notFound();
    return subject;
  }

  /** Champs exigés (ancien `verifierChamps`) : le titre toujours, le reste pour une soumission. */
  private checkFields(fields: SubjectFields, campaign: Campagne, complete: boolean): void {
    const errors: FieldError[] = [];
    const max = campaign.maxEtudiantsParSujet;
    if (!fields.title) {
      errors.push({ path: 'title', rule: 'REQUIRED', message: 'Saisissez le titre du sujet.' });
    }
    if (fields.capacity > max) {
      errors.push({
        path: 'capacity',
        rule: 'MAXIMUM',
        message: `${plural(max, 'étudiant')} au maximum selon le règlement.`,
      });
    }
    if (complete) {
      if (!fields.domain) {
        errors.push({ path: 'domain', rule: 'REQUIRED', message: 'Choisissez le domaine.' });
      }
      if (!fields.description) {
        errors.push({
          path: 'description',
          rule: 'REQUIRED',
          message: 'Saisissez la description.',
        });
      }
      if (fields.problemStatement.length < PROBLEM_STATEMENT_MIN) {
        errors.push({
          path: 'problemStatement',
          rule: 'MIN_LENGTH',
          message: `La problématique doit faire au moins ${PROBLEM_STATEMENT_MIN} caractères.`,
        });
      }
      if (fields.expectedResults.length === 0) {
        errors.push({
          path: 'expectedResults',
          rule: 'REQUIRED',
          message: 'Saisissez au moins un résultat attendu.',
        });
      }
      if (fields.technologies.length === 0) {
        errors.push({
          path: 'technologies',
          rule: 'REQUIRED',
          message: 'Saisissez au moins une technologie ou un outil.',
        });
      }
      if (!fields.skills) {
        errors.push({
          path: 'skills',
          rule: 'REQUIRED',
          message: 'Saisissez les compétences souhaitées.',
        });
      }
    }
    if (errors.length > 0) throw validationFailed(errors, 'Le sujet est incomplet.');
  }

  /** Soumission d'un brouillon : jusqu'à la fin des propositions incluse (ancien `verifierDelai`). */
  private checkProposalsOpen(campaign: Campagne): void {
    if (!this.campaigns.phases(campaign).proposalsOpen) {
      throw new ApiException(
        409,
        PFE_ERRORS.CAMPAIGN_CLOSED,
        `Les propositions de sujets sont closes depuis le ${readableDate(campaign.finPropositions)}.`,
      );
    }
  }

  /** Resoumission d'un sujet à modifier : jusqu'à la date fixée par la scolarité incluse. */
  private checkResubmissionDelay(subject: LoadedSubject, campaign: Campagne): void {
    if (subject.statut === 'BROUILLON') return this.checkProposalsOpen(campaign);
    if (subject.modifierAvant && this.campaigns.today() > dayOf(subject.modifierAvant)) {
      throw notEditable(
        `Le délai de modification a pris fin le ${readableDate(subject.modifierAvant)}. Contactez la scolarité.`,
      );
    }
  }

  /**
   * Décision de la scolarité sur un sujet en attente (`from`) : changement de statut, journal et
   * avis à l'encadrant, dans une même transaction ; 409 si le sujet n'est plus dans l'un des statuts.
   */
  private async decide(
    actor: Actor,
    ref: string,
    from: StatutSujet[],
    data: Prisma.SujetUpdateManyMutationInput,
    outcome: (subject: LoadedSubject) => { action: string; detail?: string; notice?: Notice },
    precheck?: () => void,
  ): Promise<SubjectView> {
    const subject = await this.load(ref);
    requireStatus(subject, from);
    precheck?.();
    const { action, detail, notice } = outcome(subject);

    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.sujet.updateMany({
        where: { id: subject.id, statut: { in: from } },
        data,
      });
      if (count === 0) requireStatus(await this.load(ref, tx), from);
      await this.activityLog.write(
        {
          personId: actor.personId,
          category: 'SUJET',
          action,
          object: subject.ref,
          ref: subject.ref,
          ...(detail === undefined ? {} : { detail }),
        },
        tx,
      );
      if (notice) await this.notifications.send([notice], tx);
    });
    return this.get(actor, ref);
  }

  private async logSubmission(
    tx: PfeDb,
    actor: Actor,
    ref: string,
    title: string,
    again: boolean,
  ): Promise<void> {
    await this.activityLog.write(
      {
        personId: actor.personId,
        category: 'SUJET',
        action: again ? 'Sujet soumis de nouveau' : 'Sujet soumis',
        object: ref,
        ref,
        detail: title.slice(0, 120),
      },
      tx,
    );
  }

  /**
   * Encadrants du `where` dont le nom (lu dans le référentiel, jamais stocké) contient la recherche :
   * l'ancienne recherche portait aussi sur le nom de l'enseignant.
   */
  private async supervisorsNamed(where: Prisma.SujetWhereInput, search: string): Promise<string[]> {
    const rows = await this.prisma.sujet.findMany({
      where,
      distinct: ['teacherId'],
      select: { teacherId: true },
    });
    if (rows.length === 0) return [];
    const people = await this.referentiel.getPeople(rows.map((row) => row.teacherId));
    return [...people]
      .filter(
        ([, person]) =>
          person !== null &&
          [`${person.firstName} ${person.lastName}`, `${person.lastName} ${person.firstName}`].some(
            (name) => normalizeText(name).includes(search),
          ),
      )
      .map(([id]) => id);
  }

  private async page(
    where: Prisma.SujetWhereInput,
    orderBy: Prisma.SujetOrderByWithRelationInput[],
    query: { page: number; pageSize: number },
  ): Promise<SubjectPage> {
    const [subjects, totalItems] = await Promise.all([
      this.prisma.sujet.findMany({
        where,
        include: SUBJECT_INCLUDE,
        orderBy,
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.sujet.count({ where }),
    ]);
    return {
      data: await this.toSummaries(subjects),
      pagination: pagination(query, totalItems),
    };
  }

  /**
   * Résumés des sujets (schéma SubjectSummary), dans l'ordre reçu : encadrants résolus en un appel au
   * référentiel, candidatures comptées hors retraits. Repris par les candidatures (`subject`).
   */
  async toSummaries(subjects: LoadedSubject[]): Promise<SubjectSummaryView[]> {
    if (subjects.length === 0) return [];
    const [people, counts] = await Promise.all([
      this.referentiel.getPeople(subjects.map((subject) => subject.teacherId)),
      this.applicationCounts(subjects.map((subject) => subject.id)),
    ]);
    return subjects.map((subject) =>
      toSummary(subject, people.get(subject.teacherId) ?? null, counts.get(subject.id) ?? 0),
    );
  }

  private async toView(subject: LoadedSubject): Promise<SubjectView> {
    const [summary] = await this.toSummaries([subject]);
    return {
      ...(summary as SubjectSummaryView),
      description: subject.description || null,
      problemStatement: subject.problematique || null,
      expectedResults: subject.objectifs,
      technologies: subject.technologies,
      skills: subject.competences || null,
      conditions: subject.conditions || null,
      changeRequest:
        subject.remarque && subject.modifierAvant
          ? { remark: subject.remarque, dueDate: dayOf(subject.modifierAvant) }
          : null,
      rejectionReason: subject.motifRefus,
    };
  }

  /** Candidatures par sujet, hors candidatures retirées (ancien `compterCandidatures`). */
  private async applicationCounts(subjectIds: number[]): Promise<Map<number, number>> {
    const groups = await this.prisma.candidature.groupBy({
      by: ['sujetId'],
      where: { sujetId: { in: subjectIds }, statut: { not: 'RETIREE' } },
      _count: { _all: true },
    });
    return new Map(groups.map((group) => [group.sujetId, group._count._all]));
  }
}

// ------------------------------------------------------------------ Fonctions internes

const notFound = () =>
  ApiException.fromCatalogue(ErrorCode.RESOURCE_NOT_FOUND, undefined, NOT_FOUND);

const notEditable = (message: string) =>
  new ApiException(409, PFE_ERRORS.SUBJECT_NOT_EDITABLE, message);

const changedMeanwhile = () =>
  notEditable("Le sujet vient d'être modifié par ailleurs : rechargez-le avant de recommencer.");

/** Décision possible seulement depuis `expected` (ancien `exigerStatut`). */
function requireStatus(subject: LoadedSubject, expected: StatutSujet[]): void {
  if (!expected.includes(subject.statut)) {
    throw notEditable(
      `Le sujet ${subject.ref} est ${STATUS_LABELS[subject.statut]} : cette décision n'est plus possible.`,
    );
  }
}

const EMPTY_FIELDS: SubjectFields = {
  title: '',
  domain: '',
  description: '',
  problemStatement: '',
  expectedResults: [],
  technologies: [],
  skills: '',
  conditions: '',
  capacity: 1,
};

function fieldsOf(subject: LoadedSubject): SubjectFields {
  return {
    title: subject.titre,
    domain: subject.domaine,
    description: subject.description,
    problemStatement: subject.problematique,
    expectedResults: subject.objectifs,
    technologies: subject.technologies,
    skills: subject.competences,
    conditions: subject.conditions ?? '',
    capacity: subject.capacite,
  };
}

/** Champ absent : valeur actuelle ; `null` : vidé (texte vide, liste vide). */
function mergeFields(current: SubjectFields, input: SubjectInput): SubjectFields {
  const text = (value: string | null | undefined, previous: string) =>
    value === undefined ? previous : (value ?? '');
  const list = (value: string[] | null | undefined, previous: string[]) =>
    value === undefined ? previous : (value ?? []);
  return {
    title: text(input.title, current.title),
    domain: text(input.domain, current.domain),
    description: text(input.description, current.description),
    problemStatement: text(input.problemStatement, current.problemStatement),
    expectedResults: list(input.expectedResults, current.expectedResults),
    technologies: list(input.technologies, current.technologies),
    skills: text(input.skills, current.skills),
    conditions: text(input.conditions, current.conditions),
    capacity: input.capacity ?? current.capacity,
  };
}

function toColumns(fields: SubjectFields) {
  return {
    titre: fields.title,
    domaine: fields.domain,
    description: fields.description,
    problematique: fields.problemStatement,
    objectifs: fields.expectedResults,
    technologies: fields.technologies,
    competences: fields.skills,
    conditions: fields.conditions || null,
    capacite: fields.capacity,
    recherche: searchText(fields),
  };
}

function toSummary(
  subject: LoadedSubject,
  supervisor: Person | null,
  applicationCount: number,
): SubjectSummaryView {
  return {
    ref: subject.ref,
    title: subject.titre || null,
    domain: subject.domaine || null,
    status: SUBJECT_STATUSES[subject.statut],
    supervisor: {
      id: subject.teacherId,
      firstName: supervisor?.firstName ?? null,
      lastName: supervisor?.lastName ?? null,
    },
    capacity: subject.capacite,
    placesLeft: Math.max(0, subject.capacite - subject._count.affectations),
    applicationCount,
    updatedAt: subject.updatedAt.toISOString(),
  };
}

function pagination(query: { page: number; pageSize: number }, totalItems: number) {
  return {
    page: query.page,
    pageSize: query.pageSize,
    totalItems,
    totalPages: Math.ceil(totalItems / query.pageSize),
  };
}

function emptyPage(query: { page: number; pageSize: number }): SubjectPage {
  return { data: [], pagination: pagination(query, 0) };
}
