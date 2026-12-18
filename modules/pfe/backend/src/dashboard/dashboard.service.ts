import { Inject, Injectable } from '@nestjs/common';
import { ApplicationsService } from '../applications/applications.service.js';
import { toAssignmentView, type ExportFile } from '../assignments/assignments.dto.js';
import { AssignmentsService } from '../assignments/assignments.service.js';
import { CampaignsService } from '../campaigns/campaigns.service.js';
import { isAdministration, isTeacher, type Actor } from '../common/current-actor.js';
import { xlsxWorkbook } from '../common/xlsx.js';
import { PfePrismaService } from '../database/pfe-prisma.service.js';
import { DefensesService } from '../defenses/defenses.service.js';
import type { Campagne, Prisma, StatutSujet } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { REQUIRED_DOCUMENTS } from '../projects/projects.dto.js';
import { ReferentielClient } from '../referentiel/referentiel.client.js';
import { SubjectsService } from '../subjects/subjects.service.js';
import {
  INDICATORS,
  PENDING_ACTIONS,
  UPCOMING_DEFENSES_LIMIT,
  type AdministrationDashboardView,
  type DashboardCounters,
  type DashboardKind,
  type DashboardView,
  type Indicator,
  type PendingAction,
  type StudentDashboardView,
  type TeacherDashboardView,
} from './dashboard.dto.js';

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Valeur écrite dans le classeur pour un indicateur que le référentiel n'a pas permis de calculer. */
const UNAVAILABLE = 'Référentiel injoignable';

/** Dossier complet : les trois pièces obligatoires déposées (ancien `COMPLET`). */
const COMPLETE = {
  AND: REQUIRED_DOCUMENTS.map((type) => ({ documents: { some: { type } } })),
} satisfies Prisma.AffectationWhereInput;

/** Sujets sur lesquels la scolarité doit se prononcer. */
const UNDER_REVIEW: StatutSujet[] = ['SOUMIS', 'EN_VERIFICATION'];

/**
 * Contenu du tableau de bord d'un acteur (R16) : celui du rôle le plus élevé, scolarité > enseignant
 * ou chef de département > étudiant (l'ancienne application n'avait qu'un rôle par compte).
 */
export function dashboardKind(actor: Actor): DashboardKind {
  if (isAdministration(actor)) return 'administration';
  if (isTeacher(actor)) return 'teacher';
  return 'student';
}

/**
 * Classeur des indicateurs (ancien `exportIndicateurs`) : une feuille « Indicateurs », en-tête
 * « Campagne <année> » / « Valeur », une ligne par indicateur dans l'ordre de l'ancien export ; un
 * indicateur absent (référentiel injoignable) est signalé, jamais remplacé par un nombre.
 */
export function indicatorsXlsx(
  indicators: Partial<Record<Indicator, number>>,
  annee: string,
): Buffer {
  return xlsxWorkbook(
    {
      name: 'Indicateurs',
      columns: [
        { header: `Campagne ${annee}`, width: 46 },
        { header: 'Valeur', width: 24 },
      ],
      rows: INDICATORS.map(([key, label]) => [label, indicators[key] ?? UNAVAILABLE]),
    },
    `Indicateurs PFE · campagne ${annee}`,
  );
}

/** Mesures de la campagne en cours pour la scolarité ; `null` : non calculable sans le référentiel. */
interface Measures {
  indicators: Record<Indicator, number | null>;
  actions: Record<PendingAction, number | null>;
}

/**
 * Tableaux de bord par rôle, compteurs du menu et export des indicateurs. Reprend
 * code:apps/api/src/modules/tableau-de-bord/tableau-de-bord.service.ts (`accueilEtudiant`,
 * `accueilEnseignant`, `admin`, `indicateurs`, `exportIndicateurs`, `compteurs`) ; les anciennes
 * routes `tableau-de-bord`, `accueil/enseignant` et `accueil/etudiant` sont réunies dans
 * `GET /dashboard`, dont le contenu dépend du rôle (`kind`).
 *
 * Tout est calculé sur la campagne en cours, sauf les rapports à déposer de l'enseignant (toutes
 * campagnes, R38) ; sans campagne en cours, le contenu est vide (aucune erreur), sauf ces rapports
 * et l'export (404, comme l'ancien). Lecture seule : rien n'est écrit.
 *
 * Personnes : identifiants seulement ; les noms (candidatures de l'étudiant, jurys des soutenances
 * de l'enseignant) sont lus dans le référentiel par les services repris (ApplicationsService,
 * DefensesService) : un étudiant lit sa propre fiche (`getStudent`), jamais celle d'un autre ;
 * référentiel injoignable ou personne inconnue : noms `null`. Les effectifs qui dépendent du
 * référentiel (étudiants concernés, enseignants, étudiants sans sujet) sont absents s'il ne répond pas.
 */
@Injectable()
export class DashboardService {
  constructor(
    @Inject(PfePrismaService) private readonly prisma: PfePrismaService,
    @Inject(CampaignsService) private readonly campaigns: CampaignsService,
    @Inject(ApplicationsService) private readonly applications: ApplicationsService,
    @Inject(AssignmentsService) private readonly assignments: AssignmentsService,
    @Inject(DefensesService) private readonly defenses: DefensesService,
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
    @Inject(ReferentielClient) private readonly referentiel: ReferentielClient,
    @Inject(SubjectsService) private readonly subjects: SubjectsService,
  ) {}

  /** Tableau de bord du rôle le plus élevé de l'acteur (R16). */
  async get(actor: Actor): Promise<DashboardView> {
    switch (dashboardKind(actor)) {
      case 'administration':
        return this.administration();
      case 'teacher':
        return this.teacher(actor);
      case 'student':
        return this.student(actor);
    }
  }

  /**
   * Nombres affichés dans le menu (ancien `compteurs`), selon le même rôle que le tableau de bord :
   * les avis non lus toujours ; le reste sur la campagne en cours, s'il y en a une.
   */
  async counters(actor: Actor): Promise<DashboardCounters> {
    const [notifications, campaign] = await Promise.all([
      this.notifications.unreadCount(actor.personId),
      this.campaigns.findCurrent(),
    ]);
    if (!campaign) return { notifications };
    const inCampaign = { campagneId: campaign.id };

    switch (dashboardKind(actor)) {
      case 'student': {
        const [subjects, applications] = await Promise.all([
          this.campaigns.phases(campaign).subjectsPublished
            ? this.prisma.sujet.count({ where: { ...inCampaign, statut: 'VALIDE' } })
            : Promise.resolve(0),
          this.prisma.candidature.count({
            where: { studentId: actor.personId, statut: 'EN_ATTENTE', sujet: inCampaign },
          }),
        ]);
        return { notifications, subjects, applications };
      }
      case 'teacher': {
        const mine = { ...inCampaign, teacherId: actor.personId };
        const [subjects, applications, supervised, juries] = await Promise.all([
          this.prisma.sujet.count({ where: { ...mine, statut: { not: 'REFUSE' } } }),
          this.prisma.candidature.count({ where: { statut: 'EN_ATTENTE', sujet: mine } }),
          this.prisma.affectation.count({ where: { sujet: mine } }),
          this.prisma.juryMembre.count({
            where: {
              teacherId: actor.personId,
              soutenance: { affectation: { sujet: inCampaign } },
            },
          }),
        ]);
        return { notifications, subjects, applications, supervised, juries };
      }
      case 'administration': {
        const [subjects, state, projects, defenses] = await Promise.all([
          this.prisma.sujet.count({ where: { ...inCampaign, statut: { in: UNDER_REVIEW } } }),
          this.assignments.stateCounts(campaign.id),
          this.prisma.affectation.count({
            where: { sujet: inCampaign, soutenance: { is: null }, ...COMPLETE },
          }),
          this.prisma.soutenance.count({
            where: { statut: 'PROGRAMMEE', affectation: { sujet: inCampaign } },
          }),
        ]);
        // Étudiants sans affectation (en attente ou sans candidature) : inconnus sans le référentiel.
        const assignments = state.unassigned === null ? null : state.pending + state.unassigned;
        return {
          notifications,
          subjects,
          ...(assignments === null ? {} : { assignments }),
          projects,
          defenses,
        };
      }
    }
  }

  /** Classeur des indicateurs de la campagne en cours (ancien `exportIndicateurs`) ; 404 sans campagne. */
  async export(): Promise<ExportFile> {
    const campaign = await this.campaigns.current();
    const { indicators } = await this.measure(campaign);
    return {
      fileName: 'indicateurs_pfe.xlsx',
      contentType: XLSX_TYPE,
      content: indicatorsXlsx(known(indicators), campaign.annee),
    };
  }

  // ---------------------------------------------------------------- Par rôle

  /**
   * Ancien `accueilEtudiant` : calendrier, candidatures et affectation de la campagne en cours ;
   * `canApply` (N-4), mêmes règles que l'éligibilité à un sujet.
   */
  private async student(actor: Actor): Promise<StudentDashboardView> {
    const campaign = await this.campaigns.findCurrent();
    if (!campaign) {
      return { kind: 'student', applications: [], assignment: null, canApply: false };
    }
    const [view, applications, assignment, canApply] = await Promise.all([
      this.campaigns.view(campaign),
      this.applications.listMine(actor),
      this.prisma.affectation.findFirst({
        where: { studentId: actor.personId, sujet: { campagneId: campaign.id } },
        include: { sujet: { select: { ref: true } } },
      }),
      this.subjects.canApply(campaign, actor.personId),
    ]);
    return {
      kind: 'student',
      campaign: view,
      applications: applications.data,
      assignment: assignment ? toAssignmentView(assignment) : null,
      canApply,
    };
  }

  /**
   * Ancien `accueilEnseignant` : à traiter et prochaines soutenances, campagne en cours ; sauf les
   * rapports à déposer, comptés toutes campagnes confondues (R38). Sans campagne en cours :
   * `toDo` = `reportsToFile` seul, aucune soutenance à venir.
   */
  private async teacher(actor: Actor): Promise<TeacherDashboardView> {
    const [campaign, reportsToFile] = await Promise.all([
      this.campaigns.findCurrent(),
      this.reportsToFile(actor),
    ]);
    if (!campaign) return { kind: 'teacher', toDo: { reportsToFile }, upcomingDefenses: [] };
    const mine = { teacherId: actor.personId, campagneId: campaign.id };
    const [pendingApplications, subjectsToRevise, authorizationsToUpload, upcomingDefenses] =
      await Promise.all([
        this.prisma.candidature.count({
          where: { statut: 'EN_ATTENTE', sujet: { ...mine, statut: 'VALIDE' } },
        }),
        this.prisma.sujet.count({ where: { ...mine, statut: 'A_MODIFIER' } }),
        this.prisma.affectation.count({
          where: { sujet: mine, documents: { none: { type: 'AUTORISATION' } } },
        }),
        this.defenses.listUpcoming(actor, campaign.id, UPCOMING_DEFENSES_LIMIT),
      ]);
    return {
      kind: 'teacher',
      toDo: { pendingApplications, subjectsToRevise, authorizationsToUpload, reportsToFile },
      upcomingDefenses,
    };
  }

  /**
   * Soutenances commencées que l'enseignant préside, sans rapport, dossier non archivé (ancien
   * `rapportsADeposer`), de TOUTES les campagnes (R38) : le rapport d'une soutenance d'une campagne
   * précédente se dépose encore (R37) et le tableau de bord est le seul endroit où son président la
   * retrouve (`juries/mine` ne donne que la campagne en cours). Comptée dès son début, comme le
   * dépôt du rapport l'accepte (LOG-8 ; l'ancien tableau de bord attendait sa fin).
   */
  private reportsToFile(actor: Actor): Promise<number> {
    return this.prisma.soutenance.count({
      where: {
        statut: 'PROGRAMMEE',
        debut: { lte: new Date() },
        jury: { some: { teacherId: actor.personId, role: 'PRESIDENT' } },
        affectation: { archiveLe: null },
      },
    });
  }

  /** Ancien `admin` : indicateurs de la campagne en cours et actions en attente (ordre fixe). */
  private async administration(): Promise<AdministrationDashboardView> {
    const campaign = await this.campaigns.findCurrent();
    if (!campaign) return { kind: 'administration', indicators: {}, pendingActions: [] };
    const { indicators, actions } = await this.measure(campaign);
    return {
      kind: 'administration',
      indicators: known(indicators),
      pendingActions: PENDING_ACTIONS.flatMap((code) => {
        const count = actions[code];
        return count === null ? [] : [{ code, count }];
      }),
    };
  }

  // ---------------------------------------------------------------- Mesures

  /**
   * Indicateurs et actions en attente d'une campagne (anciens `indicateurs` et `admin`). Effectifs
   * des étudiants : population de l'état des affectations (R33, AssignmentsService.stateCounts) ;
   * enseignants : enseignants en activité du référentiel.
   */
  private async measure(campaign: Campagne): Promise<Measures> {
    const now = new Date();
    const inCampaign = { campagneId: campaign.id };
    const project = { sujet: inCampaign };
    const defense = { affectation: project };
    const [
      byStatus,
      applications,
      inProgress,
      complete,
      toSchedule,
      scheduled,
      held,
      reportsFiled,
      reportsExpected,
      archived,
      state,
      teachers,
    ] = await Promise.all([
      this.prisma.sujet.groupBy({ by: ['statut'], where: inCampaign, _count: { _all: true } }),
      this.prisma.candidature.count({ where: { sujet: inCampaign } }),
      this.prisma.affectation.count({ where: { ...project, archiveLe: null } }),
      this.prisma.affectation.count({ where: { ...project, ...COMPLETE } }),
      this.prisma.affectation.count({
        where: { ...project, soutenance: { is: null }, ...COMPLETE },
      }),
      this.prisma.soutenance.count({ where: defense }),
      this.prisma.soutenance.count({ where: { ...defense, fin: { lte: now } } }),
      this.prisma.soutenance.count({ where: { ...defense, statut: 'RAPPORT_DEPOSE' } }),
      this.prisma.soutenance.count({
        where: { ...defense, statut: 'PROGRAMMEE', fin: { lte: now } },
      }),
      this.prisma.affectation.count({ where: { ...project, archiveLe: { not: null } } }),
      this.assignments.stateCounts(campaign.id),
      this.referentiel.listTeachers(),
    ]);

    const count = (statuses: StatutSujet[]) =>
      byStatus
        .filter((group) => statuses.includes(group.statut))
        .reduce((total, group) => total + group._count._all, 0);
    const validated = count(['VALIDE', 'CLOTURE']);
    const underReview = count(UNDER_REVIEW);

    return {
      indicators: {
        students: state.students,
        teachers: teachers === null ? null : teachers.length,
        subjectsProposed: byStatus
          .filter((group) => group.statut !== 'BROUILLON')
          .reduce((total, group) => total + group._count._all, 0),
        subjectsValidated: validated,
        subjectsPublished: this.campaigns.phases(campaign).subjectsPublished ? validated : 0,
        subjectsUnderReview: underReview,
        subjectsToRevise: count(['A_MODIFIER']),
        subjectsRejected: count(['REFUSE']),
        applications,
        assignedStudents: state.assigned,
        pendingStudents: state.pending,
        studentsWithoutSubject: state.unassigned,
        projectsInProgress: inProgress,
        completeProjects: complete,
        incompleteProjects: state.assigned - complete,
        defensesScheduled: scheduled,
        defensesHeld: held,
        reportsFiled,
        archivedProjects: archived,
      },
      actions: {
        subjectsToReview: underReview,
        studentsWithoutSubject: state.unassigned,
        inconsistencies: state.assignedWithPending,
        projectsToSchedule: toSchedule,
        reportsExpected,
      },
    };
  }
}

/** Indicateurs calculés seulement, dans l'ordre de l'ancien export. */
function known(indicators: Record<Indicator, number | null>): Partial<Record<Indicator, number>> {
  return Object.fromEntries(
    INDICATORS.flatMap(([key]) => {
      const value = indicators[key];
      return value === null ? [] : [[key, value]];
    }),
  );
}
