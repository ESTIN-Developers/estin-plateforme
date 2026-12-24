import { Inject, Injectable } from '@nestjs/common';
import { ErrorCode } from '@estin/shell-errors';
import { ApiException } from '@estin/shell-nest';
import { ActivityLogService } from '../activity-log/activity-log.service.js';
import { toAssignmentView, type AssignmentView } from '../assignments/assignments.dto.js';
import { CampaignsService, type CampaignPhases } from '../campaigns/campaigns.service.js';
import type { Actor } from '../common/current-actor.js';
import { readableDate } from '../common/dates.js';
import { lockStudent } from '../common/locks.js';
import { PFE_ERRORS } from '../common/pfe-errors.js';
import { plural } from '../common/text.js';
import { validationFailed } from '../common/validation.js';
import { PfePrismaService } from '../database/pfe-prisma.service.js';
import type { Campagne, Prisma, StatutCandidature } from '../generated/prisma/client.js';
import { NOTIFICATION_LINKS } from '../notifications/notification-links.js';
import { NotificationsService, type Notice } from '../notifications/notifications.service.js';
import { ReferentielClient, type Person } from '../referentiel/referentiel.client.js';
import { personView } from '../subjects/subjects.dto.js';
import { SUBJECT_INCLUDE, SubjectsService } from '../subjects/subjects.service.js';
import type {
  ApplicationInput,
  ApplicationRejectionInput,
  ApplicationStatus,
  ApplicationView,
  ReceivedQuery,
} from './applications.dto.js';

/** Statut en base → statut du contrat. */
export const APPLICATION_STATUS: Record<StatutCandidature, ApplicationStatus> = {
  EN_ATTENTE: 'pending',
  ACCEPTEE: 'accepted',
  REFUSEE: 'rejected',
  RETIREE: 'withdrawn',
};

const STATUS_COLUMN: Record<ApplicationStatus, StatutCandidature> = {
  pending: 'EN_ATTENTE',
  accepted: 'ACCEPTEE',
  rejected: 'REFUSEE',
  withdrawn: 'RETIREE',
};

const APPLICATION_INCLUDE = {
  sujet: { include: SUBJECT_INCLUDE },
} satisfies Prisma.CandidatureInclude;
type LoadedApplication = Prisma.CandidatureGetPayload<{ include: typeof APPLICATION_INCLUDE }>;

/** Sujets dont l'encadrant reçoit les candidatures (publiés). */
const RECEIVING = ['VALIDE', 'CLOTURE'] as const;

const NOT_FOUND = "Cette candidature n'existe pas.";
const NOT_FINAL_YEAR_ACCEPTANCE =
  "L'étudiant ne peut pas être affecté : le PFE est réservé aux étudiants de dernière année (3CS) inscrits cette année universitaire.";
const ACCEPTANCE_UNVERIFIED =
  "Le référentiel ne répond pas : l'inscription de l'étudiant en dernière année (3CS) ne peut pas être vérifiée. Réessayez plus tard.";
const CONDITIONS_REQUIRED = 'Confirmez que vous avez lu les conditions du sujet.';

/**
 * Candidatures des étudiants et affectations décidées par les encadrants. Reprend
 * code:apps/api/src/modules/candidature/candidature.service.ts (`postuler`, `retirer`, `miennes`,
 * `recues`, `accepter`, `refuser`) ; l'éligibilité (`verifierPostulable`) et la clôture d'un sujet
 * sont dans SubjectsService (`applicationBlockers`, `close`), l'état et l'annulation des affectations
 * dans AssignmentsService.
 *
 * Verrous (R32) : la ligne du sujet d'abord, puis le verrou consultatif de l'étudiant (`lockStudent`),
 * à l'envoi comme à l'acceptation. Les changements de statut sont conditionnés au statut lu
 * (« en attente ») : une décision concurrente donne un 409, jamais deux décisions.
 *
 * Données : identifiants seulement. Aucun nom dans le journal ni dans les avis ; les noms s'affichent
 * à la lecture, via le référentiel : un étudiant lit sa propre fiche (`getStudent`, P2 lui refuse la
 * liste des étudiants), un enseignant les noms de ses candidats (`getPeople`).
 */
@Injectable()
export class ApplicationsService {
  constructor(
    @Inject(PfePrismaService) private readonly prisma: PfePrismaService,
    @Inject(CampaignsService) private readonly campaigns: CampaignsService,
    @Inject(SubjectsService) private readonly subjects: SubjectsService,
    @Inject(ActivityLogService) private readonly activityLog: ActivityLogService,
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
    @Inject(ReferentielClient) private readonly referentiel: ReferentielClient,
  ) {}

  // ---------------------------------------------------------------- Étudiant

  /**
   * Candidater (ancien `postuler`) ; une candidature retirée au même sujet est réutilisée. Réservé
   * aux étudiants de dernière année (R46) : inscription lue dans le référentiel avant les verrous
   * (avec la promotion), décidée sous verrous avant les conditions du sujet.
   */
  async create(actor: Actor, input: ApplicationInput): Promise<ApplicationView> {
    const studentId = actor.personId;
    const [campaign, enrolment] = await Promise.all([
      this.campaigns.current(),
      this.subjects.enrolment(studentId),
    ]);
    const promotionId = enrolment.status === 'final-year' ? enrolment.student.cohortId : null;

    const id = await this.prisma.$transaction(async (tx) => {
      // R32 : le sujet (404 s'il n'existe pas), puis l'étudiant, puis les règles relues sous verrous.
      await this.subjects.loadForUpdate(tx, input.subjectRef);
      await lockStudent(tx, studentId);
      const { subject, blockers, existing } = await this.subjects.applicationBlockers(
        tx,
        campaign,
        studentId,
        input.subjectRef,
        enrolment.status,
      );
      const [blocker] = blockers;
      // R46 : l'inscription (403, ou 503 si le référentiel ne répond pas) passe avant les conditions.
      if (blocker && enrolment.status !== 'final-year') {
        throw new ApiException(blocker.status, blocker.code, blocker.message);
      }
      if (subject.conditions && input.conditionsAccepted !== true) {
        throw validationFailed(
          [{ path: 'conditionsAccepted', rule: 'REQUIRED', message: CONDITIONS_REQUIRED }],
          CONDITIONS_REQUIRED,
        );
      }
      if (blocker) throw new ApiException(blocker.status, blocker.code, blocker.message);

      const data = {
        statut: 'EN_ATTENTE' as const,
        message: input.message || null,
        motif: null,
        promotionId,
        envoyeeLe: new Date(),
        decideeLe: null,
      };
      const application = existing
        ? await tx.candidature.update({ where: { id: existing.id }, data })
        : await tx.candidature.create({ data: { ...data, sujetId: subject.id, studentId } });
      await this.notifications.send(
        [
          {
            personId: subject.teacherId,
            event: 'CANDIDATURE_NOUVELLE',
            text: `Nouvelle candidature sur votre sujet ${subject.ref}.`,
            link: NOTIFICATION_LINKS.teacherApplications(subject.ref),
          },
        ],
        tx,
      );
      return application.id;
    });
    return this.viewForStudent(actor, id);
  }

  /** Retirer une candidature en attente (ancien `retirer`) ; 404 pour celle d'un autre étudiant. */
  async withdraw(actor: Actor, id: number): Promise<ApplicationView> {
    const application = await this.prisma.candidature.findUnique({
      where: { id },
      include: { sujet: { include: { campagne: true } } },
    });
    if (!application || application.studentId !== actor.personId) throw notFound();
    const notPending = () => conflict('Seule une candidature en attente peut être retirée.');
    if (application.statut !== 'EN_ATTENTE') throw notPending();
    const campaign = application.sujet.campagne;
    const refusal = withdrawalRefusal(campaign, this.campaigns.phases(campaign));
    if (refusal !== null) throw new ApiException(409, PFE_ERRORS.CAMPAIGN_CLOSED, refusal);

    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.candidature.updateMany({
        where: { id, statut: 'EN_ATTENTE' },
        data: { statut: 'RETIREE', motif: "Retirée par l'étudiant", decideeLe: new Date() },
      });
      if (count === 0) throw notPending();
      await this.notifications.send(
        [
          {
            personId: application.sujet.teacherId,
            event: 'CANDIDATURE_RETIREE',
            text: `Un étudiant a retiré sa candidature à votre sujet ${application.sujet.ref}.`,
            link: NOTIFICATION_LINKS.teacherApplications(application.sujet.ref),
          },
        ],
        tx,
      );
    });
    return this.viewForStudent(actor, id);
  }

  /** Candidatures de l'étudiant dans la campagne en cours, les plus récentes en premier (ancien `miennes`). */
  async listMine(actor: Actor): Promise<{ data: ApplicationView[] }> {
    const campaign = await this.campaigns.findCurrent();
    if (!campaign) return { data: [] };
    const applications = await this.prisma.candidature.findMany({
      where: { studentId: actor.personId, sujet: { campagneId: campaign.id } },
      include: APPLICATION_INCLUDE,
      orderBy: [{ envoyeeLe: 'desc' }, { id: 'desc' }],
    });
    if (applications.length === 0) return { data: [] };
    const self = await this.referentiel.getStudent(actor.personId);
    return { data: await this.toViews(applications, () => self) };
  }

  // ---------------------------------------------------------------- Enseignant

  /**
   * Candidatures reçues sur les sujets publiés (validés ou clôturés) de l'enseignant connecté, dans la
   * campagne en cours (ancien `recues`) : par sujet, en attente d'abord, puis par date d'envoi ;
   * les candidatures retirées seulement sur demande (`status=withdrawn`).
   */
  async listReceived(actor: Actor, query: ReceivedQuery): Promise<{ data: ApplicationView[] }> {
    const campaign = await this.campaigns.findCurrent();
    if (!campaign) return { data: [] };
    const applications = await this.prisma.candidature.findMany({
      where: {
        sujet: {
          teacherId: actor.personId,
          campagneId: campaign.id,
          statut: { in: [...RECEIVING] },
          ...(query.subjectRef === undefined ? {} : { ref: query.subjectRef }),
        },
        statut: query.status === undefined ? { not: 'RETIREE' } : STATUS_COLUMN[query.status],
      },
      include: APPLICATION_INCLUDE,
      orderBy: [{ sujet: { ref: 'asc' } }, { statut: 'asc' }, { envoyeeLe: 'asc' }, { id: 'asc' }],
    });
    if (applications.length === 0) return { data: [] };
    const students = await this.referentiel.getPeople(applications.map((a) => a.studentId));
    return { data: await this.toViews(applications, (id) => students.get(id) ?? null) };
  }

  /**
   * Accepter : l'étudiant est affecté au sujet (ancien `accepter`). Ses autres candidatures en attente
   * sont retirées ; la dernière place prise clôt le sujet (CLOTURE) et refuse les candidatures qui
   * restent en attente. Seul l'encadrant du sujet ; 404 sinon. Candidature d'une campagne qui
   * n'est plus en cours : 409 PFE_CAMPAIGN_CLOSED. R46 : l'étudiant doit être de dernière année
   * (inscription lue avant les verrous, décidée sous verrous) : sinon 409, référentiel injoignable 503.
   */
  async accept(actor: Actor, id: number): Promise<AssignmentView> {
    const application = await this.loadOwnReceived(actor, id);
    const current = await this.campaigns.findCurrent();
    if (current?.id !== application.sujet.campagneId) {
      throw new ApiException(
        409,
        PFE_ERRORS.CAMPAIGN_CLOSED,
        'Cette candidature appartient à une campagne terminée : elle ne peut plus être acceptée.',
      );
    }
    // Inscription (R46) et promotion relevées dans le référentiel, avant les verrous.
    const enrolment = await this.subjects.enrolment(application.studentId);
    const promotionId =
      application.promotionId ??
      (enrolment.status === 'final-year' ? enrolment.student.cohortId : null);

    const outcome = await this.prisma.$transaction(async (tx) => {
      // R32 : le sujet, puis l'étudiant ; tout est relu sous verrous.
      await this.subjects.lockForUpdate(tx, application.sujetId);
      await lockStudent(tx, application.studentId);
      const fresh = await tx.candidature.findUniqueOrThrow({ where: { id } });
      if (fresh.statut !== 'EN_ATTENTE') throw alreadyDecided();
      if (enrolment.status === 'unreachable') {
        throw ApiException.fromCatalogue(
          ErrorCode.SERVICE_UNAVAILABLE,
          undefined,
          ACCEPTANCE_UNVERIFIED,
        );
      }
      if (enrolment.status === 'not-final-year') throw conflict(NOT_FINAL_YEAR_ACCEPTANCE);
      const subject = await tx.sujet.findUniqueOrThrow({
        where: { id: application.sujetId },
        include: SUBJECT_INCLUDE,
      });
      if (subject.statut !== 'VALIDE' || subject._count.affectations >= subject.capacite) {
        throw conflict(
          `Le sujet ${subject.ref} est complet ou clôturé : aucune place n'est disponible.`,
        );
      }
      const existing = await tx.affectation.findUnique({
        where: { studentId: application.studentId },
        select: { sujet: { select: { ref: true } } },
      });
      if (existing) {
        throw new ApiException(
          409,
          PFE_ERRORS.ALREADY_ASSIGNED,
          `L'étudiant ne peut pas être affecté : il est déjà affecté au sujet ${existing.sujet.ref}.`,
        );
      }

      const now = new Date();
      const assignment = await tx.affectation.create({
        data: {
          studentId: application.studentId,
          promotionId,
          sujetId: subject.id,
          candidatureId: id,
          affecteParId: actor.personId,
          affecteLe: now,
        },
      });
      // Conditionné : un retrait ou un refus validé entre-temps (sans verrou) annule l'acceptation.
      const { count } = await tx.candidature.updateMany({
        where: { id, statut: 'EN_ATTENTE' },
        data: { statut: 'ACCEPTEE', decideeLe: now },
      });
      if (count === 0) throw alreadyDecided();

      const others = await tx.candidature.findMany({
        where: { studentId: application.studentId, statut: 'EN_ATTENTE', id: { not: id } },
        select: { id: true, sujet: { select: { ref: true, teacherId: true } } },
        orderBy: { id: 'asc' },
      });
      await tx.candidature.updateMany({
        where: { id: { in: others.map((other) => other.id) }, statut: 'EN_ATTENTE' },
        data: { statut: 'RETIREE', motif: `Affectation au sujet ${subject.ref}`, decideeLe: now },
      });

      const placesLeft = subject.capacite - subject._count.affectations - 1;
      let refused: { id: number; studentId: string }[] = [];
      if (placesLeft === 0) {
        await tx.sujet.update({ where: { id: subject.id }, data: { statut: 'CLOTURE' } });
        refused = await tx.candidature.findMany({
          where: { sujetId: subject.id, statut: 'EN_ATTENTE' },
          select: { id: true, studentId: true },
          orderBy: { id: 'asc' },
        });
        await tx.candidature.updateMany({
          where: { id: { in: refused.map((r) => r.id) }, statut: 'EN_ATTENTE' },
          data: { statut: 'REFUSEE', motif: 'Le sujet est complet', decideeLe: now },
        });
      }

      await this.activityLog.write(
        {
          personId: actor.personId,
          category: 'AFFECTATION',
          action: 'Candidature acceptée',
          object: `${subject.ref} · ${application.studentId}`,
          ref: subject.ref,
          detail:
            placesLeft > 0
              ? plural(placesLeft, 'place restante', 'places restantes')
              : 'Sujet complet',
        },
        tx,
      );
      const notices: Notice[] = [
        {
          personId: application.studentId,
          event: 'CANDIDATURE_DECISION',
          text: `Votre candidature au sujet ${subject.ref} est acceptée : vous êtes affecté à ce sujet.`,
          link: NOTIFICATION_LINKS.studentProject,
        },
        ...others.map((other): Notice => ({
          personId: other.sujet.teacherId,
          event: 'CANDIDATURE_RETIREE',
          text: `Un candidat à votre sujet ${other.sujet.ref} est affecté à un autre sujet : sa candidature est retirée.`,
          link: NOTIFICATION_LINKS.teacherApplications(other.sujet.ref),
        })),
        ...refused.map((r): Notice => ({
          personId: r.studentId,
          event: 'CANDIDATURE_DECISION',
          text: `Le sujet ${subject.ref} est complet : votre candidature n'a pas été retenue.`,
          link: NOTIFICATION_LINKS.studentApplications,
        })),
      ];
      await this.notifications.send(notices, tx);
      return { assignment, ref: subject.ref };
    });
    return toAssignmentView({ ...outcome.assignment, sujet: { ref: outcome.ref } });
  }

  /** Refuser, avec un motif facultatif (ancien `refuser`). Seul l'encadrant du sujet ; 404 sinon. */
  async reject(actor: Actor, id: number, input: ApplicationRejectionInput): Promise<void> {
    const application = await this.loadOwnReceived(actor, id);
    if (application.statut !== 'EN_ATTENTE') throw alreadyDecided();
    const reason = input.reason || null;
    const ref = application.sujet.ref;

    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.candidature.updateMany({
        where: { id, statut: 'EN_ATTENTE' },
        data: { statut: 'REFUSEE', motif: reason, decideeLe: new Date() },
      });
      if (count === 0) throw alreadyDecided();
      await this.activityLog.write(
        {
          personId: actor.personId,
          category: 'AFFECTATION',
          action: 'Candidature refusée',
          object: `${ref} · ${application.studentId}`,
          ref,
          ...(reason === null ? {} : { detail: reason.slice(0, 200) }),
        },
        tx,
      );
      await this.notifications.send(
        [
          {
            personId: application.studentId,
            event: 'CANDIDATURE_DECISION',
            text: reason
              ? `Votre candidature au sujet ${ref} n'a pas été retenue : ${reason}`
              : `Votre candidature au sujet ${ref} n'a pas été retenue.`,
            link: NOTIFICATION_LINKS.studentApplications,
          },
        ],
        tx,
      );
    });
  }

  // ---------------------------------------------------------------- Lecture

  /** Candidature reçue par l'enseignant connecté (encadrant du sujet) ; 404 sinon. */
  private async loadOwnReceived(actor: Actor, id: number): Promise<LoadedApplication> {
    const application = await this.prisma.candidature.findUnique({
      where: { id },
      include: APPLICATION_INCLUDE,
    });
    if (!application || application.sujet.teacherId !== actor.personId) throw notFound();
    return application;
  }

  /** Candidature de l'étudiant connecté, son nom lu par sa propre fiche. */
  private async viewForStudent(actor: Actor, id: number): Promise<ApplicationView> {
    const [application, self] = await Promise.all([
      this.prisma.candidature.findUniqueOrThrow({ where: { id }, include: APPLICATION_INCLUDE }),
      this.referentiel.getStudent(actor.personId),
    ]);
    const [view] = await this.toViews([application], () => self);
    return view as ApplicationView;
  }

  /** Candidatures au format du contrat ; `student` donne la personne de chaque étudiant (ou `null`). */
  private async toViews(
    applications: LoadedApplication[],
    student: (studentId: string) => Person | null,
  ): Promise<ApplicationView[]> {
    const summaries = await this.subjects.toSummaries(applications.map((a) => a.sujet));
    return applications.map((application, index) => {
      const subject = summaries[index];
      if (!subject) throw new Error(`Résumé du sujet ${application.sujet.ref} manquant`);
      return {
        id: application.id,
        status: APPLICATION_STATUS[application.statut],
        subject,
        student: personView(application.studentId, student(application.studentId)),
        message: application.message,
        rejectionReason: application.motif,
        createdAt: application.envoyeeLe.toISOString(),
      };
    });
  }
}

// ------------------------------------------------------------------ Règles

/**
 * Pourquoi une candidature en attente ne peut pas être retirée (409 PFE_CAMPAIGN_CLOSED), selon la
 * phase de sa campagne (LOG-3) ; `null` si les candidatures sont ouvertes (retrait possible).
 */
export function withdrawalRefusal(campaign: Campagne, phases: CampaignPhases): string | null {
  if (!campaign.active) {
    return `La campagne ${campaign.annee} est close : la candidature ne peut plus être retirée.`;
  }
  if (phases.applicationsOpen) return null;
  if (phases.applicationsClosed) {
    return `Les candidatures sont closes depuis le ${readableDate(campaign.clotureCandidatures)} : la candidature ne peut plus être retirée.`;
  }
  return `Les candidatures ouvriront le ${readableDate(campaign.ouvertureCandidatures)} : la candidature pourra être retirée à partir de cette date.`;
}

// ------------------------------------------------------------------ Fonctions internes

const notFound = () =>
  ApiException.fromCatalogue(ErrorCode.RESOURCE_NOT_FOUND, undefined, NOT_FOUND);

const conflict = (message: string) =>
  ApiException.fromCatalogue(ErrorCode.RESOURCE_CONFLICT, undefined, message);

const alreadyDecided = () => conflict('Cette candidature a déjà été traitée.');
