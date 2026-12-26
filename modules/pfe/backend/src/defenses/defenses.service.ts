import { Inject, Injectable, Logger } from '@nestjs/common';
import { ErrorCode, type FieldError } from '@estin/shell-errors';
import { ApiException } from '@estin/shell-nest';
import { ActivityLogService, type PfeDb } from '../activity-log/activity-log.service.js';
import { CampaignsService } from '../campaigns/campaigns.service.js';
import { isAdministration, type Actor } from '../common/current-actor.js';
import {
  addDays,
  dayOf,
  localDay,
  localInstant,
  localTime,
  minutesOf,
  pfeTimeZone,
  readableDate,
  toDateColumn,
} from '../common/dates.js';
import { lockPlanning } from '../common/locks.js';
import { PFE_ERRORS } from '../common/pfe-errors.js';
import { frenchList } from '../common/text.js';
import { validationFailed } from '../common/validation.js';
import { PfePrismaService } from '../database/pfe-prisma.service.js';
import type {
  Campagne,
  JuryMembre,
  Prisma,
  RoleJury,
  Soutenance,
  TypeDocument,
} from '../generated/prisma/client.js';
import { JuriesService } from '../juries/juries.service.js';
import { NOTIFICATION_LINKS } from '../notifications/notification-links.js';
import { NotificationsService, type Notice } from '../notifications/notifications.service.js';
import {
  DOCUMENT_IN_SENTENCE,
  JURY_ORDER,
  REQUIRED_DOCUMENTS,
  UPLOAD_ACTIONS,
  documentFileName,
} from '../projects/projects.dto.js';
import {
  ProjectsService,
  checkFile,
  lockProject,
  toDefenseView,
} from '../projects/projects.service.js';
import { ReferentielClient } from '../referentiel/referentiel.client.js';
import type { RoomAvailabilityView } from '../rooms-availability/rooms-availability.dto.js';
import { RoomsAvailabilityService } from '../rooms-availability/rooms-availability.service.js';
import { StorageService } from '../storage/storage.service.js';
import { personView, type SubjectSummaryView } from '../subjects/subjects.dto.js';
import { SUBJECT_INCLUDE, SubjectsService } from '../subjects/subjects.service.js';
import {
  DECISION_COLUMN,
  DECISION_LABELS,
  ROLE_LABELS,
  type AvailabilityView,
  type DayPlanningView,
  type DefenseDetailView,
  type DefenseScheduleInput,
  type ReportInput,
  type ScheduleCheckCode,
  type ScheduleCheckView,
  type ScheduleField,
  type ScheduleInput,
  type VerificationView,
} from './defenses.dto.js';

/** Soutenance lue en entier : jury, dossier (affectation) et sujet. */
const DEFENSE_INCLUDE = {
  jury: true,
  affectation: { include: { sujet: { include: SUBJECT_INCLUDE } } },
} satisfies Prisma.SoutenanceInclude;
type LoadedDefense = Prisma.SoutenanceGetPayload<{ include: typeof DEFENSE_INCLUDE }>;

/** Ce que les vérifications lisent du dossier. */
const PROJECT_SELECT = {
  id: true,
  studentId: true,
  archiveLe: true,
  sujet: { select: { ref: true, teacherId: true, campagneId: true } },
  documents: { select: { type: true } },
} satisfies Prisma.AffectationSelect;
type CheckedProject = Prisma.AffectationGetPayload<{ select: typeof PROJECT_SELECT }>;

/**
 * Nature d'un échec, qui fixe l'erreur d'une programmation refusée : `overlap` (salle ou membre du
 * jury pris sur un créneau qui chevauche) → 409 PFE_SCHEDULE_CONFLICT ; `state` (dossier, autre
 * soutenance de l'étudiant) → 409 RESOURCE_CONFLICT ; `input` (créneau, salle, composition du jury)
 * → 422 VALIDATION_FAILED.
 */
type FailureKind = 'overlap' | 'state' | 'input';
type Check = ScheduleCheckView & { kind?: FailureKind };

/** Ce qui est lu dans le référentiel (P2) avant la transaction : salles et enseignants en activité. */
interface PlanningContext {
  /** Salles candidates (R28). */
  openRooms: Map<string, RoomAvailabilityView>;
  /** Toutes les salles connues (référentiel et décisions de la scolarité), pour les messages. */
  allRooms: Map<string, RoomAvailabilityView>;
  /** Enseignants en activité du référentiel ; `null` si P2 ne répond pas (contrôle sauté). */
  activeTeachers: Set<string> | null;
}

/**
 * Transactions d'écriture : la ligne du dossier et le verrou du planning peuvent faire attendre une
 * programmation concurrente ; la durée par défaut de Prisma (5 s) inclurait cette attente.
 */
const WRITE_TRANSACTION = { timeout: 15_000 };

const DEFENSE_NOT_FOUND = "Cette soutenance n'existe pas.";
const PROJECT_NOT_FOUND = "Ce dossier n'existe pas.";
const OUT_OF_SCOPE =
  "Cette soutenance n'est accessible qu'à l'étudiant concerné, à son encadrant, aux membres du jury et à la scolarité. Votre tentative est enregistrée dans le journal.";
const PRESIDENT_ONLY = 'Seul le président du jury ou la scolarité dépose le rapport de soutenance.';

/**
 * Soutenances : planning, disponibilités, vérification et programmation (sans conflit de salle ni de
 * jury), déplacement, annulation, rapport du jury et archivage du dossier ; soutenances d'un juré.
 * Reprend code:apps/api/src/modules/soutenance/soutenance.service.ts (`verifier`, `verifierPour`,
 * `programmer`, `modifier`, `annuler`, `detail`, `mesJurys`, `deposerRapport`, `archiver`) et
 * planning.service.ts (`planning`, `creneaux`, `jures`, `duJour`, `versEvenement`).
 *
 * Concurrence (R36) : toute écriture prend d'abord la ligne du dossier (affectation, `FOR UPDATE`,
 * comme les dépôts de pièces et l'annulation d'une affectation) ; la programmation et le déplacement
 * prennent ENSUITE le verrou du planning (`lockPlanning`), refont toutes les vérifications sous ce
 * verrou, puis écrivent : deux programmations simultanées ne peuvent pas occuper la même salle ou le
 * même juré sur des créneaux qui se chevauchent.
 *
 * Données : identifiants seulement. Aucun nom de personne dans le journal, les avis ni les messages ;
 * les noms s'affichent à la lecture, via le référentiel (un étudiant ne résout que sa propre fiche).
 */
@Injectable()
export class DefensesService {
  private readonly timeZone = pfeTimeZone();
  private readonly logger = new Logger('DefensesService');

  constructor(
    @Inject(PfePrismaService) private readonly prisma: PfePrismaService,
    @Inject(CampaignsService) private readonly campaigns: CampaignsService,
    @Inject(SubjectsService) private readonly subjects: SubjectsService,
    @Inject(ProjectsService) private readonly projects: ProjectsService,
    @Inject(JuriesService) private readonly juries: JuriesService,
    @Inject(RoomsAvailabilityService) private readonly rooms: RoomsAvailabilityService,
    @Inject(ActivityLogService) private readonly activityLog: ActivityLogService,
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
    @Inject(ReferentielClient) private readonly referentiel: ReferentielClient,
    @Inject(StorageService) private readonly storage: StorageService,
  ) {}

  // ---------------------------------------------------------------- Planning

  /**
   * Planning d'un jour (ancien `planning`) : par défaut le premier jour à venir qui a des soutenances,
   * sinon le dernier jour de soutenances (plage ou soutenance), sinon aujourd'hui.
   */
  async planning(actor: Actor, date?: string): Promise<DayPlanningView> {
    const day = date ?? (await this.defaultDay());
    const defenses = await this.prisma.soutenance.findMany({
      where: this.dayWhere(day),
      include: DEFENSE_INCLUDE,
      orderBy: [{ debut: 'asc' }, { roomId: 'asc' }],
    });
    return { date: day, defenses: await this.toViews(actor, defenses) };
  }

  /**
   * Pour programmer une soutenance (ancien `disponibilites`) : créneaux du jour (libres ou non),
   * salles ouvertes aux soutenances, jurés possibles et planning du jour.
   */
  async availability(actor: Actor, date?: string): Promise<AvailabilityView> {
    const planning = await this.planning(actor, date);
    const day = planning.date ?? this.campaigns.today();
    const openRooms = await this.rooms.openRooms();
    const [slots, jurors] = await Promise.all([
      this.campaigns.timeSlotsOn(
        day,
        openRooms.map((room) => room.roomId),
      ),
      this.juries.eligibleJurors(),
    ]);
    return { slots, rooms: openRooms, jurors, planning };
  }

  // ---------------------------------------------------------------- Vérification et programmation

  /**
   * Vérification à blanc (ancien `verifierPour`) : `excludeRef` désigne la soutenance que l'on
   * déplace (ignorée dans les conflits) ; elle doit être celle du dossier vérifié.
   */
  async verify(input: ScheduleInput, excludeRef?: string): Promise<VerificationView> {
    const campaign = await this.campaigns.current();
    let excludeId: number | undefined;
    if (excludeRef !== undefined) {
      const moved = await this.prisma.soutenance.findUnique({
        where: { ref: excludeRef },
        select: { id: true, affectationId: true },
      });
      if (!moved) throw defenseNotFound();
      if (moved.affectationId !== input.projectId) {
        const message = `La soutenance ${excludeRef} n'est pas celle de ce dossier.`;
        throw validationFailed(
          [{ path: 'query.excludeRef', rule: 'NOT_ALLOWED', message }],
          message,
        );
      }
      excludeId = moved.id;
    }
    const context = await this.context();
    const project = await this.loadProject(this.prisma, input.projectId);
    const result = await this.check(this.prisma, campaign, project, input, context, excludeId);
    return {
      ok: result.checks.every((check) => check.ok),
      checks: result.checks.map(publicCheck),
      start: result.start.toISOString(),
      end: result.end.toISOString(),
    };
  }

  /**
   * Programme une soutenance (ancien `programmer`) : dossier complet de la campagne en cours, créneau
   * à venir dans une plage, salle ouverte et libre, jury de trois enseignants autorisés et libres
   * (président, examinateur, et l'encadrant), aucune autre soutenance pour l'étudiant.
   */
  async schedule(actor: Actor, input: ScheduleInput): Promise<DefenseDetailView> {
    const campaign = await this.campaigns.current();
    const context = await this.context();
    const ref = await this.prisma.$transaction(async (tx) => {
      await lockProject(tx, input.projectId);
      await lockPlanning(tx);
      const project = await this.loadProject(tx, input.projectId);
      const result = await this.check(tx, campaign, project, input, context);
      requireSchedulable(result.checks);

      const [row] = await tx.$queryRaw<{ id: bigint }[]>`
        SELECT nextval(pg_get_serial_sequence('"pfe"."soutenances"', 'id')) AS id`;
      const id = Number(row?.id);
      const ref = `S-${String(id).padStart(4, '0')}`;
      const defense = await tx.soutenance.create({
        data: {
          id,
          ref,
          affectationId: project.id,
          roomId: input.roomId,
          debut: result.start,
          fin: result.end,
          observations: input.remarks || null,
          programmeeParId: actor.personId,
          jury: { create: juryRows(input, project.sujet.teacherId) },
        },
        include: { jury: true },
      });
      const when = this.when(defense.debut, roomName(context, defense.roomId));
      const subjectRef = project.sujet.ref;
      await this.activityLog.write(
        {
          personId: actor.personId,
          category: 'SOUTENANCE',
          action: 'Soutenance programmée',
          object: `${subjectRef} · ${project.studentId}`,
          ref: subjectRef,
          detail: `${ref} · ${when}`,
        },
        tx,
      );
      await this.notifications.send(
        convocation(defense, project.studentId, subjectRef, when, 'programmée'),
        tx,
      );
      return ref;
    }, WRITE_TRANSACTION);
    return this.view(actor, ref);
  }

  /**
   * Déplace la soutenance ou change le jury (ancien `modifier`) : seulement tant que le rapport n'est
   * pas déposé ; mêmes vérifications, la soutenance déplacée étant ignorée dans les conflits.
   */
  async reschedule(
    actor: Actor,
    ref: string,
    input: DefenseScheduleInput,
  ): Promise<DefenseDetailView> {
    const found = await this.find(ref);
    const campaign = await this.campaigns.current();
    const context = await this.context();
    await this.prisma.$transaction(async (tx) => {
      await lockProject(tx, found.affectationId);
      await lockPlanning(tx);
      const before = await tx.soutenance.findUnique({
        where: { id: found.id },
        include: { jury: true },
      });
      if (!before) throw defenseNotFound();
      if (before.statut !== 'PROGRAMMEE') {
        throw conflict('Le rapport est déposé : la soutenance ne peut plus être modifiée.');
      }
      const project = await this.loadProject(tx, found.affectationId);
      const result = await this.check(tx, campaign, project, input, context, before.id);
      requireSchedulable(result.checks);

      await tx.juryMembre.deleteMany({ where: { soutenanceId: before.id } });
      const after = await tx.soutenance.update({
        where: { id: before.id },
        data: {
          roomId: input.roomId,
          debut: result.start,
          fin: result.end,
          observations: input.remarks || null,
          jury: { create: juryRows(input, project.sujet.teacherId) },
        },
        include: { jury: true },
      });
      const subjectRef = project.sujet.ref;
      const whenBefore = this.when(before.debut, roomName(context, before.roomId));
      const whenAfter = this.when(after.debut, roomName(context, after.roomId));
      await this.activityLog.write(
        {
          personId: actor.personId,
          category: 'SOUTENANCE',
          action: 'Soutenance modifiée',
          object: `${subjectRef} · ${project.studentId}`,
          ref: subjectRef,
          detail: `${ref} · ${whenBefore} devient ${whenAfter}`,
        },
        tx,
      );
      const removed = sortJury(before.jury).filter(
        (member) => !after.jury.some((kept) => kept.teacherId === member.teacherId),
      );
      await this.notifications.send(
        [
          ...convocation(after, project.studentId, subjectRef, whenAfter, 'modifiée'),
          ...removed.map((member): Notice => ({
            personId: member.teacherId,
            event: 'SOUTENANCE_PROGRAMMEE',
            text: `Vous ne siégez plus au jury de la soutenance ${ref} (sujet ${subjectRef}).`,
            link: NOTIFICATION_LINKS.teacherJuries,
          })),
        ],
        tx,
      );
    }, WRITE_TRANSACTION);
    return this.view(actor, ref);
  }

  /** Annule une soutenance programmée (ancien `annuler`) : plus possible après le dépôt du rapport. */
  async cancel(actor: Actor, ref: string, input: { reason: string }): Promise<void> {
    const found = await this.find(ref);
    const label = (await this.referentiel.getRooms([found.roomId])).get(found.roomId)?.label;
    await this.prisma.$transaction(async (tx) => {
      await lockProject(tx, found.affectationId);
      const defense = await tx.soutenance.findUnique({
        where: { id: found.id },
        include: {
          jury: true,
          affectation: { select: { studentId: true, sujet: { select: { ref: true } } } },
        },
      });
      if (!defense) throw defenseNotFound();
      if (defense.statut !== 'PROGRAMMEE') {
        throw conflict('Le rapport est déposé : la soutenance ne peut plus être annulée.');
      }
      await tx.soutenance.delete({ where: { id: defense.id } });

      const subjectRef = defense.affectation.sujet.ref;
      const studentId = defense.affectation.studentId;
      const when = this.when(defense.debut, label ?? defense.roomId);
      await this.activityLog.write(
        {
          personId: actor.personId,
          category: 'SOUTENANCE',
          action: 'Soutenance annulée',
          object: `${subjectRef} · ${studentId}`,
          ref: subjectRef,
          detail: `${ref} · ${when} · ${input.reason.slice(0, 160)}`,
        },
        tx,
      );
      await this.notifications.send(
        [
          {
            personId: studentId,
            event: 'SOUTENANCE_PROGRAMMEE',
            text: `Votre soutenance du ${when} est annulée : ${input.reason}`,
            link: NOTIFICATION_LINKS.studentProject,
          },
          ...sortJury(defense.jury).map((member): Notice => ({
            personId: member.teacherId,
            event: 'SOUTENANCE_PROGRAMMEE',
            text: `La soutenance ${ref} (sujet ${subjectRef}) du ${when} est annulée : ${input.reason}`,
            link: NOTIFICATION_LINKS.teacherJuries,
          })),
        ],
        tx,
      );
    }, WRITE_TRANSACTION);
  }

  // ---------------------------------------------------------------- Lecture

  /**
   * Détail d'une soutenance (ancien `detail`) : l'étudiant, son encadrant, les membres du jury et la
   * scolarité ; sinon 404, et la tentative est inscrite au journal (ancien `exigerAcces`).
   */
  async get(actor: Actor, ref: string): Promise<DefenseDetailView> {
    const defense = await this.load(ref);
    if (!canAccess(actor, defense)) {
      await this.refuseAccess(actor, defense);
      throw defenseNotFound();
    }
    const [view] = await this.toViews(actor, [defense]);
    return view as DefenseDetailView;
  }

  /**
   * Soutenances de la campagne en cours où l'enseignant connecté siège (ancien `mesJurys`), par date ;
   * `myRole` = son rôle. Sans campagne en cours : aucune.
   */
  async listMine(actor: Actor): Promise<{ data: DefenseDetailView[] }> {
    const campaign = await this.campaigns.findCurrent();
    if (!campaign) return { data: [] };
    const defenses = await this.prisma.soutenance.findMany({
      where: {
        jury: { some: { teacherId: actor.personId } },
        affectation: { sujet: { campagneId: campaign.id } },
      },
      include: DEFENSE_INCLUDE,
      orderBy: [{ debut: 'asc' }, { id: 'asc' }],
    });
    return { data: await this.toViews(actor, defenses) };
  }

  /**
   * Prochaines soutenances d'une campagne où l'enseignant connecté siège (ancien
   * `TableauDeBordService.accueilEnseignant`, `prochainesSoutenances`) : celles qui commencent après
   * maintenant, par date, `limit` au plus ; `myRole` = son rôle.
   */
  async listUpcoming(
    actor: Actor,
    campaignId: number,
    limit: number,
  ): Promise<DefenseDetailView[]> {
    const defenses = await this.prisma.soutenance.findMany({
      where: {
        debut: { gt: new Date() },
        jury: { some: { teacherId: actor.personId } },
        affectation: { sujet: { campagneId: campaignId } },
      },
      include: DEFENSE_INCLUDE,
      orderBy: [{ debut: 'asc' }, { id: 'asc' }],
      take: limit,
    });
    return this.toViews(actor, defenses);
  }

  // ---------------------------------------------------------------- Rapport et archivage

  /**
   * Dépose le rapport de soutenance (ancien `deposerRapport`) : le président du jury ou la scolarité,
   * après le début de la soutenance, tant que le dossier n'est pas archivé, quelle que soit la
   * campagne en cours (R37). Chaque dépôt crée une version de la pièce RAPPORT_SOUTENANCE (même
   * stockage et mêmes contrôles que les pièces du dossier, taille maximale de la campagne du
   * dossier) et enregistre la décision et la note.
   */
  async fileReport(
    actor: Actor,
    ref: string,
    input: ReportInput,
    content: Buffer | undefined,
  ): Promise<DefenseDetailView> {
    const defense = await this.load(ref);
    if (!canAccess(actor, defense)) {
      await this.refuseAccess(actor, defense);
      throw new ApiException(403, PFE_ERRORS.NOT_IN_SCOPE, OUT_OF_SCOPE);
    }
    const isPresident = defense.jury.some(
      (member) => member.role === 'PRESIDENT' && member.teacherId === actor.personId,
    );
    if (!isAdministration(actor) && !isPresident) {
      throw new ApiException(403, PFE_ERRORS.NOT_IN_SCOPE, PRESIDENT_ONLY);
    }
    this.requireReportable(defense, defense.affectation.archiveLe);
    // R37 : aucune condition sur la campagne en cours (une soutenance d'une campagne précédente
    // reçoit son rapport) ; taille maximale fixée par la campagne du dossier.
    const { tailleMaxDocumentMo } = await this.prisma.campagne.findUniqueOrThrow({
      where: { id: defense.affectation.sujet.campagneId },
      select: { tailleMaxDocumentMo: true },
    });
    const file = checkFile(content, tailleMaxDocumentMo);

    const stored = await this.storage.save(file);
    try {
      await this.prisma.$transaction(async (tx) => {
        await lockProject(tx, defense.affectationId);
        const fresh = await tx.soutenance.findUnique({
          where: { id: defense.id },
          include: {
            affectation: {
              select: {
                archiveLe: true,
                documents: {
                  where: { type: 'RAPPORT_SOUTENANCE' },
                  orderBy: { version: 'desc' },
                  take: 1,
                },
              },
            },
          },
        });
        if (!fresh) throw defenseNotFound();
        this.requireReportable(fresh, fresh.affectation.archiveLe);
        const previous = fresh.affectation.documents[0] ?? null;
        const version = (previous?.version ?? 0) + 1;
        const subjectRef = defense.affectation.sujet.ref;
        const type: TypeDocument = 'RAPPORT_SOUTENANCE';
        const document = await tx.document.create({
          data: {
            affectationId: defense.affectationId,
            type,
            version,
            nomFichier: documentFileName(subjectRef, type, version),
            cleStockage: stored.key,
            taille: stored.size,
            sha256: stored.sha256,
            deposeParId: actor.personId,
          },
        });
        const decision = DECISION_COLUMN[input.decision];
        await tx.soutenance.update({
          where: { id: defense.id },
          data: { statut: 'RAPPORT_DEPOSE', decision, note: input.grade ?? null },
        });
        await this.activityLog.write(
          {
            personId: actor.personId,
            category: 'DOCUMENT',
            action: UPLOAD_ACTIONS[type][previous ? 1 : 0],
            object: `${subjectRef} · ${defense.affectation.studentId}`,
            ref: subjectRef,
            detail: `${document.nomFichier} · ${DECISION_LABELS[decision]}`,
          },
          tx,
        );
        await this.notifications.send(
          [
            {
              personId: defense.affectation.studentId,
              event: 'RAPPORT_DEPOSE',
              text: 'Le rapport de votre soutenance est déposé.',
              link: NOTIFICATION_LINKS.studentProject,
            },
            {
              personId: defense.affectation.sujet.teacherId,
              event: 'RAPPORT_SUIVI',
              text: `Le rapport de la soutenance ${ref} (sujet ${subjectRef}) est déposé.`,
              link: NOTIFICATION_LINKS.teacherSupervised,
            },
          ],
          tx,
        );
      }, WRITE_TRANSACTION);
    } catch (error) {
      await this.storage.remove(stored.key).catch((cleanup: unknown) => {
        this.logger.error(`Fichier ${stored.key} non retiré après un dépôt refusé`, cleanup);
      });
      throw error;
    }
    return this.view(actor, ref);
  }

  /**
   * Archive le dossier après le dépôt du rapport (ancien `archiver`), quelle que soit la campagne en
   * cours (R37).
   */
  async archive(actor: Actor, ref: string): Promise<DefenseDetailView> {
    const found = await this.find(ref);
    await this.prisma.$transaction(async (tx) => {
      await lockProject(tx, found.affectationId);
      const defense = await tx.soutenance.findUnique({
        where: { id: found.id },
        include: {
          affectation: {
            select: {
              archiveLe: true,
              studentId: true,
              sujet: { select: { ref: true, teacherId: true } },
            },
          },
        },
      });
      if (!defense) throw defenseNotFound();
      if (defense.statut !== 'RAPPORT_DEPOSE') {
        throw conflict(
          "Le dossier ne peut être archivé qu'après le dépôt du rapport de soutenance.",
        );
      }
      if (defense.affectation.archiveLe) throw conflict('Le dossier est déjà archivé.');
      await tx.affectation.update({
        where: { id: found.affectationId },
        data: { archiveLe: new Date() },
      });
      const subjectRef = defense.affectation.sujet.ref;
      await this.activityLog.write(
        {
          personId: actor.personId,
          category: 'DOCUMENT',
          action: 'Dossier archivé',
          object: `${subjectRef} · ${defense.affectation.studentId}`,
          ref: subjectRef,
        },
        tx,
      );
      await this.notifications.send(
        [
          {
            personId: defense.affectation.studentId,
            event: 'DOSSIER_ARCHIVE',
            text: 'Votre dossier de PFE est archivé.',
            link: NOTIFICATION_LINKS.studentProject,
          },
          {
            personId: defense.affectation.sujet.teacherId,
            event: 'DOSSIER_ARCHIVE',
            text: `Le dossier d'un étudiant de votre sujet ${subjectRef} est archivé.`,
            link: NOTIFICATION_LINKS.teacherSupervised,
          },
        ],
        tx,
      );
    }, WRITE_TRANSACTION);
    return this.view(actor, ref);
  }

  // ---------------------------------------------------------------- Vérifications (ancien `verifier`)

  /**
   * Toutes les vérifications d'une programmation, dans l'ordre : dossier, créneau, salle, composition
   * du jury, disponibilité de ses membres, autre soutenance de l'étudiant. `db` : la transaction (sous
   * le verrou du planning) pour programmer, le client pour une vérification à blanc.
   */
  private async check(
    db: PfeDb,
    campaign: Campagne,
    project: CheckedProject,
    input: DefenseScheduleInput,
    context: PlanningContext,
    excludeId?: number,
  ): Promise<{ checks: Check[]; start: Date; end: Date }> {
    const duration = campaign.dureeSoutenanceMin;
    const start = localInstant(input.date, input.start, this.timeZone);
    const end = new Date(start.getTime() + duration * 60_000);
    const endTime = localTime(end, this.timeZone);
    const hours = `${input.start} – ${endTime}`;
    const overlapping = { id: { not: excludeId }, debut: { lt: end }, fin: { gt: start } };
    const checks: Check[] = [projectCheck(project, campaign)];

    // Créneau à venir, dans une plage ouverte.
    if (start <= new Date()) {
      checks.push(
        failure(
          'TIME_SLOT',
          'input',
          `Le créneau ${hours} du ${readableDate(toDateColumn(input.date))} est déjà passé.`,
          { field: 'date' },
        ),
      );
    } else {
      const slots = await db.plageSoutenance.findMany({
        where: { date: toDateColumn(input.date) },
        orderBy: { debut: 'asc' },
      });
      const slot = slots.find(
        (candidate) =>
          minutesOf(input.start) >= minutesOf(candidate.debut) &&
          minutesOf(input.start) + duration <= minutesOf(candidate.fin),
      );
      checks.push(
        slot
          ? success('TIME_SLOT', `Créneau ${hours} dans la plage ${slot.debut} – ${slot.fin}.`)
          : failure(
              'TIME_SLOT',
              'input',
              `Aucune plage de soutenances ne couvre ${hours} le ${readableDate(toDateColumn(input.date))}.`,
              { field: 'start' },
            ),
      );
    }

    // Salle ouverte aux soutenances et libre.
    const room = context.openRooms.get(input.roomId);
    if (!room) {
      const known = context.allRooms.get(input.roomId);
      checks.push(
        failure(
          'ROOM',
          'input',
          known && !known.available
            ? `${roomName(context, input.roomId, true)} n'est pas disponible${known.remark ? ` : ${known.remark}` : ''}.`
            : `La salle ${input.roomId} n'est pas ouverte aux soutenances.`,
          { field: 'roomId' },
        ),
      );
    } else {
      const busy = await db.soutenance.findFirst({
        where: { roomId: input.roomId, ...overlapping },
        orderBy: { debut: 'asc' },
        select: { ref: true, debut: true, fin: true },
      });
      const name = roomName(context, input.roomId, true);
      checks.push(
        busy
          ? failure(
              'ROOM',
              'overlap',
              `${name} est occupée de ${localTime(busy.debut, this.timeZone)} à ${localTime(busy.fin, this.timeZone)} par la soutenance ${busy.ref}.`,
              { field: 'roomId', defenseRef: busy.ref },
            )
          : success('ROOM', `${name} libre de ${input.start} à ${endTime}.`),
      );
    }

    // Composition du jury : deux enseignants en activité, autorisés aux jurys, autres que l'encadrant.
    const supervisorId = project.sujet.teacherId;
    const ineligible = await this.juries.ineligibleAmong([input.presidentId, input.examinerId], db);
    const composition: Check[] = [];
    for (const [teacherId, field, role, chosen] of [
      [input.presidentId, 'presidentId', 'président', 'Le président choisi'],
      [input.examinerId, 'examinerId', 'examinateur', "L'examinateur choisi"],
    ] as const) {
      const detail = { field, teacherId };
      if (context.activeTeachers && !context.activeTeachers.has(teacherId)) {
        composition.push(
          failure(
            'JURY',
            'input',
            `${chosen} (${teacherId}) n'est pas un enseignant en activité du référentiel.`,
            detail,
          ),
        );
      } else if (ineligible.has(teacherId)) {
        composition.push(
          failure(
            'JURY',
            'input',
            `${chosen} (${teacherId}) n'est pas autorisé à siéger aux jurys.`,
            detail,
          ),
        );
      } else if (teacherId === supervisorId) {
        composition.push(
          failure(
            'JURY',
            'input',
            `${chosen} (${teacherId}) est l'encadrant, déjà troisième membre du jury : choisissez un autre ${role}.`,
            detail,
          ),
        );
      }
    }
    if (input.presidentId === input.examinerId) {
      composition.push(
        failure(
          'JURY',
          'input',
          "Le président et l'examinateur doivent être deux enseignants différents.",
          { field: 'examinerId' },
        ),
      );
    }
    checks.push(
      ...(composition.length > 0
        ? composition
        : [success('JURY', 'Jury de 3 enseignants avec un président.')]),
    );

    // Chaque membre du jury est libre (l'encadrant compris : le conflit porte alors sur l'heure).
    const members = distinctMembers([
      { teacherId: input.presidentId, field: 'presidentId', role: 'PRESIDENT' },
      { teacherId: input.examinerId, field: 'examinerId', role: 'EXAMINATEUR' },
      { teacherId: supervisorId, field: 'start', role: 'ENCADRANT' },
    ]);
    const conflicts = await db.juryMembre.findMany({
      where: {
        teacherId: { in: members.map((member) => member.teacherId) },
        soutenance: overlapping,
      },
      include: { soutenance: { select: { ref: true, debut: true } } },
      orderBy: [{ soutenance: { debut: 'asc' } }, { soutenanceId: 'asc' }],
    });
    const busyMembers = members.flatMap((member) =>
      conflicts
        .filter((conflict) => conflict.teacherId === member.teacherId)
        .map((conflict) =>
          failure(
            'JURY_MEMBERS',
            'overlap',
            `${member.teacherId} (${ROLE_LABELS[member.role]}) siège déjà au jury de la soutenance ${conflict.soutenance.ref} sur ce créneau.`,
            {
              field: member.field,
              teacherId: member.teacherId,
              defenseRef: conflict.soutenance.ref,
            },
          ),
        ),
    );
    checks.push(
      ...(busyMembers.length > 0
        ? busyMembers
        : [
            success(
              'JURY_MEMBERS',
              members.length === 1
                ? 'Le membre du jury est libre sur ce créneau.'
                : `Les ${members.length} membres du jury sont libres sur ce créneau.`,
            ),
          ]),
    );

    // L'étudiant n'a pas d'autre soutenance.
    const other = await db.soutenance.findFirst({
      where: { affectationId: project.id, id: { not: excludeId } },
      select: { ref: true },
    });
    checks.push(
      other
        ? failure(
            'STUDENT',
            'state',
            `L'étudiant a déjà une soutenance programmée (${other.ref}).`,
            { defenseRef: other.ref },
          )
        : success('STUDENT', "L'étudiant n'a pas d'autre soutenance."),
    );

    return { checks, start, end };
  }

  /**
   * Lu dans le référentiel AVANT toute transaction (aucun appel réseau sous verrou) : salles
   * candidates (R28) et connues, enseignants en activité.
   */
  private async context(): Promise<PlanningContext> {
    const [{ open, all }, teachers] = await Promise.all([
      this.rooms.overview(),
      this.referentiel.listTeachers(),
    ]);
    return {
      openRooms: new Map(open.map((room) => [room.roomId, room])),
      allRooms: new Map(all.map((room) => [room.roomId, room])),
      activeTeachers: teachers ? new Set(teachers.map((teacher) => teacher.id)) : null,
    };
  }

  // ---------------------------------------------------------------- Fonctions internes

  private async loadProject(db: PfeDb, id: number): Promise<CheckedProject> {
    const project = await db.affectation.findUnique({ where: { id }, select: PROJECT_SELECT });
    if (!project) {
      throw ApiException.fromCatalogue(ErrorCode.RESOURCE_NOT_FOUND, undefined, PROJECT_NOT_FOUND);
    }
    return project;
  }

  private async load(ref: string): Promise<LoadedDefense> {
    const defense = await this.prisma.soutenance.findUnique({
      where: { ref },
      include: DEFENSE_INCLUDE,
    });
    if (!defense) throw defenseNotFound();
    return defense;
  }

  private async find(ref: string): Promise<Pick<Soutenance, 'id' | 'affectationId' | 'roomId'>> {
    const defense = await this.prisma.soutenance.findUnique({
      where: { ref },
      select: { id: true, affectationId: true, roomId: true },
    });
    if (!defense) throw defenseNotFound();
    return defense;
  }

  /** Soutenance au format du contrat, après une écriture. */
  private async view(actor: Actor, ref: string): Promise<DefenseDetailView> {
    const [view] = await this.toViews(actor, [await this.load(ref)]);
    return view as DefenseDetailView;
  }

  /** Rapport possible (ancien `possibiliteRapport`) : dossier non archivé, soutenance commencée. */
  private requireReportable(defense: Pick<Soutenance, 'debut'>, archivedAt: Date | null): void {
    if (archivedAt) throw conflict('Le dossier est archivé.');
    if (defense.debut > new Date()) {
      throw conflict(
        `Le rapport se dépose après la soutenance, prévue le ${this.day(defense.debut)} à ${localTime(defense.debut, this.timeZone)}.`,
      );
    }
  }

  /** Inscrit un accès refusé au journal (ancien `exigerAcces`). */
  private async refuseAccess(actor: Actor, defense: LoadedDefense): Promise<void> {
    await this.activityLog.write({
      personId: actor.personId,
      category: 'ACCES',
      action: 'Accès refusé',
      object: `Soutenance ${defense.ref}`,
      ref: defense.affectation.sujet.ref,
    });
    this.logger.warn(`Accès refusé à la soutenance ${defense.ref} pour ${actor.personId}`);
  }

  /** Jour par défaut du planning (ancien `planning`, sans date). */
  private async defaultDay(): Promise<string> {
    const today = this.campaigns.today();
    const [slots, defenses] = await Promise.all([
      this.prisma.plageSoutenance.findMany({ select: { date: true }, distinct: ['date'] }),
      this.prisma.soutenance.findMany({ select: { debut: true } }),
    ]);
    const defenseDays = new Set(defenses.map((defense) => localDay(defense.debut, this.timeZone)));
    const days = [...new Set([...slots.map((slot) => dayOf(slot.date)), ...defenseDays])].sort();
    return days.find((day) => day >= today && defenseDays.has(day)) ?? days.at(-1) ?? today;
  }

  /** Soutenances qui commencent ce jour-là (heure locale de l'établissement). */
  private dayWhere(day: string) {
    return {
      debut: {
        gte: localInstant(day, '00:00', this.timeZone),
        lt: localInstant(addDays(day, 1), '00:00', this.timeZone),
      },
    };
  }

  /** « 18 juin 2027 » pour un instant, jour local. */
  private day(instant: Date): string {
    return readableDate(toDateColumn(localDay(instant, this.timeZone)));
  }

  /** « 18 juin 2027 à 09:00, Salle C101 » (ancien `quand`) ; salle par son libellé, sinon son identifiant. */
  private when(start: Date, room: string): string {
    return `${this.day(start)} à ${localTime(start, this.timeZone)}, ${room}`;
  }

  /**
   * Soutenances au format du contrat : personnes résolues en un appel (un étudiant ne résout que sa
   * fiche), sujets via SubjectsService.toSummaries, libellés des salles via le référentiel.
   */
  private async toViews(actor: Actor, defenses: LoadedDefense[]): Promise<DefenseDetailView[]> {
    if (defenses.length === 0) return [];
    const subjects = [
      ...new Map(defenses.map((d) => [d.affectation.sujet.id, d.affectation.sujet])).values(),
    ];
    const [people, summaries, rooms] = await Promise.all([
      this.projects.peopleFor(
        actor,
        defenses.flatMap((d) => [d.affectation.studentId, ...d.jury.map((m) => m.teacherId)]),
      ),
      this.subjects.toSummaries(subjects),
      this.referentiel.getRooms([...new Set(defenses.map((d) => d.roomId))]),
    ]);
    const summaryOf = new Map(summaries.map((summary) => [summary.ref, summary]));
    return defenses.map((defense) => ({
      ...toDefenseView(
        defense.affectation,
        defense,
        rooms.get(defense.roomId)?.label ?? null,
        people,
        actor,
      ),
      student: personView(defense.affectation.studentId, people.get(defense.affectation.studentId)),
      subject: summaryOf.get(defense.affectation.sujet.ref) as SubjectSummaryView,
    }));
  }
}

// ------------------------------------------------------------------ Règles

const defenseNotFound = () =>
  ApiException.fromCatalogue(ErrorCode.RESOURCE_NOT_FOUND, undefined, DEFENSE_NOT_FOUND);

const conflict = (message: string) =>
  ApiException.fromCatalogue(ErrorCode.RESOURCE_CONFLICT, undefined, message);

/** L'étudiant, son encadrant, les membres du jury et la scolarité (ancien `exigerAcces`). */
function canAccess(actor: Actor, defense: LoadedDefense): boolean {
  return (
    isAdministration(actor) ||
    defense.affectation.studentId === actor.personId ||
    defense.affectation.sujet.teacherId === actor.personId ||
    defense.jury.some((member) => member.teacherId === actor.personId)
  );
}

/** Dossier programmable : de la campagne en cours, non archivé, les trois pièces déposées. */
function projectCheck(project: CheckedProject, campaign: Campagne): Check {
  if (project.sujet.campagneId !== campaign.id) {
    return failure(
      'PROJECT',
      'state',
      'Ce dossier appartient à une campagne terminée : il ne se programme plus.',
    );
  }
  if (project.archiveLe) return failure('PROJECT', 'state', 'Le dossier est archivé.');
  const missing = REQUIRED_DOCUMENTS.filter(
    (type) => !project.documents.some((document) => document.type === type),
  );
  if (missing.length > 0) {
    const pieces = frenchList(missing.map((type) => DOCUMENT_IN_SENTENCE[type]));
    return failure(
      'PROJECT',
      'state',
      missing.length === 1 ? `Pièce manquante : ${pieces}.` : `Pièces manquantes : ${pieces}.`,
    );
  }
  return success('PROJECT', 'Les 3 pièces du dossier sont déposées.');
}

/**
 * Programmation refusée si une vérification échoue (ancien `exigerAucunConflit`) ; toutes les
 * vérifications sont renvoyées dans `detail.checks` (409) ou leurs champs dans `detail.fields` (422).
 */
function requireSchedulable(checks: Check[]): void {
  const failed = checks.filter((check) => !check.ok);
  if (failed.length === 0) return;
  const message =
    failed.length === 1
      ? '1 point à régler avant de confirmer la soutenance.'
      : `${failed.length} points à régler avant de confirmer la soutenance.`;
  const fields: FieldError[] = failed.flatMap((check) =>
    check.detail?.field
      ? [{ path: check.detail.field, rule: check.code, message: check.message }]
      : [],
  );
  const detail = { checks: checks.map(publicCheck), fields };
  if (failed.some((check) => check.kind === 'overlap')) {
    throw new ApiException(409, PFE_ERRORS.SCHEDULE_CONFLICT, message, detail);
  }
  if (failed.some((check) => check.kind === 'state')) {
    throw ApiException.fromCatalogue(ErrorCode.RESOURCE_CONFLICT, detail, message);
  }
  throw validationFailed(fields, message);
}

const success = (code: ScheduleCheckCode, message: string): Check => ({ code, ok: true, message });

const failure = (
  code: ScheduleCheckCode,
  kind: FailureKind,
  message: string,
  detail?: ScheduleCheckView['detail'],
): Check => ({ code, ok: false, message, ...(detail ? { detail } : {}), kind });

/** Vérification au format du contrat (sans sa nature interne). */
function publicCheck({ kind, ...check }: Check): ScheduleCheckView {
  void kind;
  return check;
}

/** Libellé de la salle (référentiel), sinon son identifiant ; en début de phrase : « La salle sal-… ». */
function roomName(context: PlanningContext, roomId: string, sentenceStart = false): string {
  const label = context.allRooms.get(roomId)?.label ?? null;
  if (label) return label;
  return sentenceStart ? `La salle ${roomId}` : roomId;
}

/** Les trois membres du jury : président, examinateur, encadrant (ancien `programmer`). */
function juryRows(input: DefenseScheduleInput, supervisorId: string) {
  return [
    { teacherId: input.presidentId, role: 'PRESIDENT' as const },
    { teacherId: input.examinerId, role: 'EXAMINATEUR' as const },
    { teacherId: supervisorId, role: 'ENCADRANT' as const },
  ];
}

/** Membres dont on vérifie la disponibilité, une fois chacun (le premier rôle l'emporte). */
function distinctMembers(
  members: { teacherId: string; field: ScheduleField; role: RoleJury }[],
): { teacherId: string; field: ScheduleField; role: RoleJury }[] {
  return members.filter(
    (member, index) => members.findIndex((other) => other.teacherId === member.teacherId) === index,
  );
}

/** Jury dans l'ordre président, examinateur, encadrant. */
function sortJury<T extends Pick<JuryMembre, 'role'>>(jury: T[]): T[] {
  return [...jury].sort((a, b) => JURY_ORDER[a.role] - JURY_ORDER[b.role]);
}

/** Convocation (ancien `avisConvocation`) : l'étudiant, puis chaque membre du jury ; sans nom. */
function convocation(
  defense: Soutenance & { jury: JuryMembre[] },
  studentId: string,
  subjectRef: string,
  when: string,
  verb: 'programmée' | 'modifiée',
): Notice[] {
  return [
    {
      personId: studentId,
      event: 'SOUTENANCE_PROGRAMMEE',
      text: `Votre soutenance est ${verb} : ${when}.`,
      link: NOTIFICATION_LINKS.studentProject,
    },
    ...sortJury(defense.jury).map((member): Notice => ({
      personId: member.teacherId,
      event: 'SOUTENANCE_PROGRAMMEE',
      text:
        `Soutenance ${verb} : vous siégez comme ${ROLE_LABELS[member.role]} au jury de la ` +
        `soutenance ${defense.ref} (sujet ${subjectRef}), ${when}.`,
      link: NOTIFICATION_LINKS.teacherJuries,
    })),
  ];
}
