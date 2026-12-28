import { Inject, Injectable } from '@nestjs/common';
import { ErrorCode } from '@estin/shell-errors';
import { ApiException } from '@estin/shell-nest';
import { ActivityLogService } from '../activity-log/activity-log.service.js';
import { CampaignsService } from '../campaigns/campaigns.service.js';
import type { Actor } from '../common/current-actor.js';
import { localDay, pfeTimeZone, readableDate, toDateColumn } from '../common/dates.js';
import { PFE_LEVEL } from '../common/enrolment.js';
import { lockStudent } from '../common/locks.js';
import { normalizeText, plural } from '../common/text.js';
import { PfePrismaService } from '../database/pfe-prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { NOTIFICATION_LINKS } from '../notifications/notification-links.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { ReferentielClient, type Person, type Student } from '../referentiel/referentiel.client.js';
import { personView } from '../subjects/subjects.dto.js';
import { SUBJECT_STATUSES, SubjectsService } from '../subjects/subjects.service.js';
import { assignmentsPdf, assignmentsXlsx, type ExportRow } from './assignments-export.js';
import { CANCELLATION_INCLUDE, cancellationBlocker, cancellationRefusal } from './cancellation.js';
import {
  toAssignmentView,
  type AssignmentCheckView,
  type AssignmentFilter,
  type AssignmentPage,
  type AssignmentQuery,
  type AssignmentRowView,
  type AssignmentState,
  type CancellationInput,
  type ExportFile,
  type ExportQuery,
} from './assignments.dto.js';

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const STATE_LABELS: Record<AssignmentState, string> = {
  assigned: 'Affecté',
  pending: 'En attente',
  unassigned: 'Non affecté',
};

const ASSIGNMENT_INCLUDE = {
  sujet: { select: { ref: true, titre: true, teacherId: true } },
  // Ce qui empêche l'annulation (`cancellationBlocker`) : soutenance, pièces déposées.
  ...CANCELLATION_INCLUDE,
} satisfies Prisma.AffectationInclude;
type LoadedAssignment = Prisma.AffectationGetPayload<{ include: typeof ASSIGNMENT_INCLUDE }>;

/** Ligne de l'état, avant mise en forme (écran ou fichier). */
interface StateRow {
  studentId: string;
  /** Lu dans le référentiel ; `null` si inconnu ou injoignable. */
  person: Person | null;
  registrationNumber: string | null;
  promotionId: string | null;
  assignment: LoadedAssignment | null;
  pending: number;
  state: AssignmentState;
}

/** Étudiants de l'état d'une campagne (R33), avant toute lecture de nom. */
interface Population {
  /** Inscrits de niveau PFE_LEVEL lus dans le référentiel ; `null` si P2 ne répond pas. */
  listed: Map<string, Student> | null;
  /** Étudiants connus du module dans la campagne (candidature ou affectation), absents de `listed`. */
  known: string[];
  assignmentOf: Map<string, LoadedAssignment>;
  /** Candidatures en attente par étudiant. */
  pendingOf: Map<string, number>;
  /** Promotion relevée à la candidature la plus récente. */
  applicationPromotionOf: Map<string, string>;
}

/**
 * Effectifs de l'état des affectations d'une campagne (tableau de bord). `students` et `unassigned`
 * valent `null` si le référentiel ne répond pas : les inscrits sans candidature ni affectation ne
 * sont alors pas connus ; les autres effectifs viennent de la base.
 */
export interface AssignmentStateCounts {
  students: number | null;
  assigned: number;
  pending: number;
  unassigned: number | null;
  /** Étudiants affectés qui gardent une candidature en attente (ancien `incoherences`). */
  assignedWithPending: number;
}

const collator = new Intl.Collator('fr', { sensitivity: 'base' });

/**
 * État des affectations, contrôles de la campagne, export et annulation, pour la scolarité. Reprend
 * code:apps/api/src/modules/candidature/candidature.service.ts (`etat`, `lignesEtat`, `controles`,
 * `annulerAffectation`), affectation.controller.ts (`exporter`) et etat-export.ts.
 *
 * Les étudiants ne sont plus une table du module : l'état réunit les étudiants inscrits de dernière
 * année du référentiel (`listStudents`, niveau PFE_LEVEL, année en cours) et ceux que le module
 * connaît dans la campagne en cours (candidature ou affectation). Les filtres, le tri par nom et la
 * pagination se font donc ici, en mémoire. Si le référentiel ne répond pas : les étudiants connus du
 * module seulement, noms `null` (export : identifiants, noms vides), jamais d'erreur.
 */
@Injectable()
export class AssignmentsService {
  private readonly timeZone = pfeTimeZone();

  constructor(
    @Inject(PfePrismaService) private readonly prisma: PfePrismaService,
    @Inject(CampaignsService) private readonly campaigns: CampaignsService,
    @Inject(SubjectsService) private readonly subjects: SubjectsService,
    @Inject(ActivityLogService) private readonly activityLog: ActivityLogService,
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
    @Inject(ReferentielClient) private readonly referentiel: ReferentielClient,
  ) {}

  // ---------------------------------------------------------------- État

  /** Page de l'état des affectations (ancien `etat`). */
  async list(query: AssignmentQuery): Promise<AssignmentPage> {
    const rows = await this.stateRows(query);
    const page = rows.slice((query.page - 1) * query.pageSize, query.page * query.pageSize);
    const supervisors = await this.supervisorsOf(page);
    return {
      data: page.map((row) => toRowView(row, supervisors)),
      pagination: {
        page: query.page,
        pageSize: query.pageSize,
        totalItems: rows.length,
        totalPages: Math.ceil(rows.length / query.pageSize),
      },
    };
  }

  /** État filtré en Excel ou en PDF (anciens `exporter` et `lignesEtat`), noms lus à l'export. */
  async export(query: ExportQuery): Promise<ExportFile> {
    const [campaign, rows] = await Promise.all([
      this.campaigns.findCurrent(),
      this.stateRows(query),
    ]);
    const supervisors = await this.supervisorsOf(rows);
    const today = this.campaigns.today();
    const title = `État des affectations${campaign ? ` · campagne ${campaign.annee}` : ''}`;
    const filters = [
      query.promotionId && `promotion ${query.promotionId}`,
      query.teacherId && `encadrant ${query.teacherId}`,
      query.state !== 'all' && `état ${STATE_LABELS[query.state].toLowerCase()}`,
      query.q && `recherche « ${query.q} »`,
    ].filter(Boolean);
    const subtitle =
      `Édité le ${readableDate(toDateColumn(today))} · ` +
      (filters.length > 0 ? filters.join(', ') : 'tous les étudiants');
    const lines = rows.map((row) => this.toExportRow(row, supervisors));
    const fileName = `etat_affectations_${today}`;
    return query.format === 'xlsx'
      ? {
          fileName: `${fileName}.xlsx`,
          contentType: XLSX_TYPE,
          content: assignmentsXlsx(lines, title),
        }
      : {
          fileName: `${fileName}.pdf`,
          contentType: 'application/pdf',
          content: assignmentsPdf(lines, title, subtitle),
        };
  }

  /**
   * Effectifs de l'état des affectations d'une campagne, pour le tableau de bord (ancien
   * `TableauDeBordService.indicateurs` : `etudiants`, `affectes`, `enAttente`, `sansSujet` ; `admin` :
   * `incoherences`), sur la même population que l'état (R33). Aucun nom n'est lu.
   */
  async stateCounts(campaignId: number): Promise<AssignmentStateCounts> {
    const population = await this.population(campaignId);
    const students = studentsOf(population);
    const inState = (state: AssignmentState) =>
      students.filter((id) => stateOf(population, id) === state).length;
    const reachable = population.listed !== null;
    return {
      students: reachable ? students.length : null,
      assigned: inState('assigned'),
      pending: inState('pending'),
      unassigned: reachable ? inState('unassigned') : null,
      assignedWithPending: students.filter(
        (id) => population.assignmentOf.has(id) && (population.pendingOf.get(id) ?? 0) > 0,
      ).length,
    };
  }

  // ---------------------------------------------------------------- Contrôles

  /** Incohérences, sujets sans candidature ou sans affectation (ancien `controles`). */
  async listChecks(): Promise<{ data: AssignmentCheckView[] }> {
    const campaign = await this.campaigns.findCurrent();
    if (!campaign) return { data: [] };
    const inCampaign = { campagneId: campaign.id };
    const [subjects, acceptedWithout, pendingGroups] = await Promise.all([
      this.prisma.sujet.findMany({
        where: { ...inCampaign, statut: { notIn: ['BROUILLON', 'REFUSE'] } },
        include: {
          _count: {
            select: {
              affectations: true,
              candidatures: { where: { statut: { not: 'RETIREE' } } },
            },
          },
        },
        orderBy: { ref: 'asc' },
      }),
      this.prisma.candidature.findMany({
        where: { statut: 'ACCEPTEE', affectation: { is: null }, sujet: inCampaign },
        select: { id: true, studentId: true, sujet: { select: { ref: true } } },
        orderBy: { id: 'asc' },
      }),
      this.prisma.candidature.groupBy({
        by: ['studentId'],
        where: { statut: 'EN_ATTENTE', sujet: inCampaign },
        _count: { _all: true },
      }),
    ]);
    const pendingOf = new Map(pendingGroups.map((g) => [g.studentId, g._count._all]));
    const assignedWithPending = await this.prisma.affectation.findMany({
      where: { studentId: { in: [...pendingOf.keys()] }, sujet: inCampaign },
      select: { studentId: true, sujet: { select: { ref: true } } },
      orderBy: { studentId: 'asc' },
    });

    const overCapacity = subjects.filter((s) => s._count.affectations > s.capacite);
    const notValidated = subjects.filter(
      (s) => s._count.affectations > 0 && s.statut !== 'VALIDE' && s.statut !== 'CLOTURE',
    );
    const withoutApplication = subjects.filter(
      (s) => s.statut === 'VALIDE' && s._count.candidatures === 0,
    );
    const withoutAssignment = subjects.filter(
      (s) => s._count.candidatures > 0 && s._count.affectations === 0,
    );
    const teacherIds = [...withoutApplication, ...withoutAssignment].map((s) => s.teacherId);
    const teachers =
      teacherIds.length > 0
        ? await this.referentiel.getPeople(teacherIds)
        : new Map<string, Person | null>();
    const summary = (s: (typeof subjects)[number]) => ({
      ref: s.ref,
      title: s.titre || null,
      supervisor: personView(s.teacherId, teachers.get(s.teacherId)),
    });
    const refs = (items: { ref: string }[]) => items.map((item) => item.ref).join(', ');

    return {
      data: [
        check(
          'CAPACITY',
          overCapacity,
          "Aucun sujet ne compte plus d'étudiants affectés que de places.",
          (items) =>
            `Plus d'étudiants affectés que de places : ${items
              .map((s) => `${s.ref} (${s._count.affectations} pour ${plural(s.capacite, 'place')})`)
              .join(', ')}.`,
          (items) => ({
            subjects: items.map((s) => ({
              ref: s.ref,
              assigned: s._count.affectations,
              capacity: s.capacite,
            })),
          }),
        ),
        check(
          'SUBJECT_STATUS',
          notValidated,
          "Aucun étudiant n'est affecté à un sujet non validé.",
          (items) => `Étudiants affectés à un sujet non validé : ${refs(items)}.`,
          (items) => ({
            subjects: items.map((s) => ({ ref: s.ref, status: SUBJECT_STATUSES[s.statut] })),
          }),
        ),
        check(
          'ACCEPTED_WITHOUT_ASSIGNMENT',
          acceptedWithout,
          'Toute candidature acceptée a son affectation.',
          (items) =>
            `Candidatures acceptées sans affectation enregistrée : ${items
              .map((a) => `${a.sujet.ref} · ${a.studentId}`)
              .join(', ')}.`,
          (items) => ({
            applications: items.map((a) => ({
              id: a.id,
              subjectRef: a.sujet.ref,
              studentId: a.studentId,
            })),
          }),
        ),
        check(
          'PENDING_AFTER_ASSIGNMENT',
          assignedWithPending,
          'Aucun étudiant affecté ne garde de candidature en attente.',
          (items) =>
            `Étudiants affectés qui gardent des candidatures en attente : ${items
              .map((a) => `${a.studentId} (${a.sujet.ref})`)
              .join(', ')}.`,
          (items) => ({
            students: items.map((a) => ({
              studentId: a.studentId,
              subjectRef: a.sujet.ref,
              pendingApplications: pendingOf.get(a.studentId) ?? 0,
            })),
          }),
        ),
        check(
          'SUBJECTS_WITHOUT_APPLICATION',
          withoutApplication,
          'Chaque sujet ouvert a reçu au moins une candidature.',
          (items) =>
            `${plural(items.length, 'sujet ouvert', 'sujets ouverts')} sans candidature : ${refs(items)}.`,
          (items) => ({ subjects: items.map(summary) }),
        ),
        check(
          'SUBJECTS_WITHOUT_ASSIGNMENT',
          withoutAssignment,
          'Chaque sujet qui a reçu des candidatures a au moins un étudiant affecté.',
          (items) =>
            `${plural(items.length, 'sujet', 'sujets')} avec des candidatures mais sans affectation : ${refs(items)}.`,
          (items) => ({ subjects: items.map(summary) }),
        ),
      ],
    };
  }

  // ---------------------------------------------------------------- Annulation

  /**
   * Annuler une affectation avant tout dépôt de pièce et toute soutenance (ancien `annulerAffectation`) :
   * la candidature acceptée est retirée, un sujet clôturé est rouvert.
   * Verrous (R32) : le sujet, puis l'étudiant, puis la ligne de l'affectation (un dépôt de pièce
   * concurrent attend, ou est vu).
   */
  async cancel(actor: Actor, id: number, input: CancellationInput): Promise<void> {
    const found = await this.prisma.affectation.findUnique({
      where: { id },
      select: { sujetId: true, studentId: true },
    });
    if (!found) throw notFound();

    await this.prisma.$transaction(async (tx) => {
      await this.subjects.lockForUpdate(tx, found.sujetId);
      await lockStudent(tx, found.studentId);
      await tx.$executeRaw`SELECT id FROM "pfe"."affectations" WHERE id = ${id} FOR UPDATE`;
      const assignment = await tx.affectation.findUnique({
        where: { id },
        include: {
          ...CANCELLATION_INCLUDE,
          sujet: { select: { ref: true, statut: true, teacherId: true } },
        },
      });
      if (!assignment) throw notFound();
      // Même règle que `cancellationBlocker` de l'état des affectations (M-5).
      const blocker = cancellationBlocker(assignment);
      if (blocker) throw conflict(cancellationRefusal(blocker));

      const ref = assignment.sujet.ref;
      await tx.affectation.delete({ where: { id } });
      if (assignment.candidatureId !== null) {
        await tx.candidature.update({
          where: { id: assignment.candidatureId },
          data: {
            statut: 'RETIREE',
            motif: `Affectation annulée par la scolarité : ${input.reason}`,
            decideeLe: new Date(),
          },
        });
      }
      if (assignment.sujet.statut === 'CLOTURE') {
        await tx.sujet.update({ where: { id: assignment.sujetId }, data: { statut: 'VALIDE' } });
      }
      await this.activityLog.write(
        {
          personId: actor.personId,
          category: 'AFFECTATION',
          action: 'Affectation annulée',
          object: `${ref} · ${assignment.studentId}`,
          ref,
          detail: input.reason.slice(0, 200),
        },
        tx,
      );
      await this.notifications.send(
        [
          {
            personId: assignment.studentId,
            event: 'AFFECTATION_ANNULEE',
            text: `La scolarité a annulé votre affectation au sujet ${ref} : ${input.reason}`,
            link: NOTIFICATION_LINKS.studentProject,
          },
          {
            personId: assignment.sujet.teacherId,
            event: 'AFFECTATION_ANNULEE',
            text: `La scolarité a annulé l'affectation d'un étudiant à votre sujet ${ref} : ${input.reason}`,
            link: NOTIFICATION_LINKS.teacherSupervised,
          },
        ],
        tx,
      );
    });
  }

  // ---------------------------------------------------------------- Lignes de l'état

  /**
   * Toutes les lignes de l'état, filtrées et triées par nom (inconnus en dernier, par identifiant) :
   * étudiants inscrits de niveau PFE_LEVEL du référentiel et étudiants connus du module dans la
   * campagne en cours. Promotion : celle relevée à l'affectation, sinon à la dernière candidature,
   * sinon celle du référentiel.
   */
  private async stateRows(filter: AssignmentFilter): Promise<StateRow[]> {
    const campaign = await this.campaigns.findCurrent();
    if (!campaign) return [];
    const population = await this.population(campaign.id);
    const { listed, known, assignmentOf, pendingOf, applicationPromotionOf } = population;
    const people =
      known.length > 0 ? await this.referentiel.getPeople(known) : new Map<string, Person | null>();

    const rows = studentsOf(population).map((studentId): StateRow => {
      const listedStudent = listed?.get(studentId);
      const assignment = assignmentOf.get(studentId) ?? null;
      return {
        studentId,
        person: listedStudent ?? people.get(studentId) ?? null,
        registrationNumber: listedStudent?.registrationNumber ?? null,
        promotionId:
          assignment?.promotionId ??
          applicationPromotionOf.get(studentId) ??
          listedStudent?.cohortId ??
          null,
        assignment,
        pending: pendingOf.get(studentId) ?? 0,
        state: stateOf(population, studentId),
      };
    });

    const search = normalizeText(filter.q ?? '');
    return rows
      .filter(
        (row) =>
          (filter.state === 'all' || row.state === filter.state) &&
          (filter.promotionId === undefined || row.promotionId === filter.promotionId) &&
          (filter.teacherId === undefined ||
            row.assignment?.sujet.teacherId === filter.teacherId) &&
          (search === '' || matches(row, search)),
      )
      .sort(byName);
  }

  /**
   * Étudiants de l'état d'une campagne (R33), sans les noms : inscrits de niveau PFE_LEVEL du
   * référentiel et étudiants connus du module dans la campagne (candidature ou affectation), avec
   * leur affectation et leurs candidatures en attente.
   */
  private async population(campaignId: number): Promise<Population> {
    const inCampaign = { sujet: { campagneId: campaignId } };
    const [assignments, applications, listed] = await Promise.all([
      this.prisma.affectation.findMany({ where: inCampaign, include: ASSIGNMENT_INCLUDE }),
      this.prisma.candidature.findMany({
        where: inCampaign,
        select: { studentId: true, statut: true, promotionId: true },
        orderBy: [{ envoyeeLe: 'desc' }, { id: 'desc' }],
      }),
      this.referentiel.listStudents({ level: PFE_LEVEL, status: 'enrolled' }),
    ]);

    const pendingOf = new Map<string, number>();
    const applicationPromotionOf = new Map<string, string>();
    for (const application of applications) {
      if (application.statut === 'EN_ATTENTE') {
        pendingOf.set(application.studentId, (pendingOf.get(application.studentId) ?? 0) + 1);
      }
      if (application.promotionId && !applicationPromotionOf.has(application.studentId)) {
        applicationPromotionOf.set(application.studentId, application.promotionId);
      }
    }
    const listedOf = listed === null ? null : new Map(listed.map((s) => [s.id, s]));
    return {
      listed: listedOf,
      known: [...new Set([...assignments, ...applications].map((row) => row.studentId))].filter(
        (id) => !listedOf?.has(id),
      ),
      assignmentOf: new Map(assignments.map((a) => [a.studentId, a])),
      pendingOf,
      applicationPromotionOf,
    };
  }

  /** Encadrants des lignes affectées, résolus en un appel au référentiel. */
  private async supervisorsOf(rows: StateRow[]): Promise<Map<string, Person | null>> {
    const ids = rows.flatMap((row) => (row.assignment ? [row.assignment.sujet.teacherId] : []));
    return ids.length > 0 ? this.referentiel.getPeople(ids) : new Map();
  }

  private toExportRow(row: StateRow, supervisors: Map<string, Person | null>): ExportRow {
    const assignment = row.assignment;
    const supervisor = assignment ? supervisors.get(assignment.sujet.teacherId) : null;
    return {
      studentName: fullName(row.person),
      studentId: row.studentId,
      registrationNumber: row.registrationNumber ?? '',
      promotionId: row.promotionId ?? '',
      subjectRef: assignment?.sujet.ref ?? '',
      subjectTitle: assignment
        ? assignment.sujet.titre
        : row.pending > 0
          ? plural(row.pending, 'candidature en attente', 'candidatures en attente')
          : 'Aucun sujet',
      supervisorName: fullName(supervisor ?? null),
      supervisorId: assignment?.sujet.teacherId ?? '',
      assignedOn: assignment
        ? readableDate(toDateColumn(localDay(assignment.affecteLe, this.timeZone)))
        : '',
      state: STATE_LABELS[row.state],
    };
  }
}

// ------------------------------------------------------------------ Fonctions internes

const notFound = () =>
  ApiException.fromCatalogue(
    ErrorCode.RESOURCE_NOT_FOUND,
    undefined,
    "Cette affectation n'existe pas.",
  );

const conflict = (message: string) =>
  ApiException.fromCatalogue(ErrorCode.RESOURCE_CONFLICT, undefined, message);

/** Un contrôle : satisfait sans élément en défaut ; message et détail selon les éléments. */
function check<T>(
  code: AssignmentCheckView['code'],
  items: T[],
  okMessage: string,
  failMessage: (items: T[]) => string,
  detail: (items: T[]) => Record<string, unknown>,
): AssignmentCheckView {
  return {
    code,
    ok: items.length === 0,
    message: items.length === 0 ? okMessage : failMessage(items),
    detail: detail(items),
  };
}

/** Étudiants de l'état : inscrits du référentiel, puis étudiants connus du module. */
function studentsOf(population: Population): string[] {
  return [...new Set([...(population.listed?.keys() ?? []), ...population.known])];
}

/** Affecté ; sinon, au moins une candidature en attente ; sinon, non affecté. */
function stateOf(population: Population, studentId: string): AssignmentState {
  if (population.assignmentOf.has(studentId)) return 'assigned';
  return (population.pendingOf.get(studentId) ?? 0) > 0 ? 'pending' : 'unassigned';
}

function toRowView(row: StateRow, supervisors: Map<string, Person | null>): AssignmentRowView {
  const assignment = row.assignment;
  return {
    student: personView(row.studentId, row.person),
    promotionId: row.promotionId,
    state: row.state,
    assignment: assignment ? toAssignmentView(assignment) : null,
    supervisor: assignment
      ? personView(assignment.sujet.teacherId, supervisors.get(assignment.sujet.teacherId))
      : null,
    pendingApplications: row.pending,
    cancellationBlocker: assignment ? cancellationBlocker(assignment) : null,
  };
}

/** Recherche : nom et prénom (dans les deux ordres, sans accents), début du matricule, identifiant. */
function matches(row: StateRow, search: string): boolean {
  const person = row.person;
  const names = person
    ? [`${person.firstName} ${person.lastName}`, `${person.lastName} ${person.firstName}`]
    : [];
  return (
    names.some((name) => normalizeText(name).includes(search)) ||
    (row.registrationNumber?.startsWith(search) ?? false) ||
    row.studentId.startsWith(search)
  );
}

/** Par nom puis prénom ; les étudiants sans nom connu ensuite, par identifiant. */
function byName(a: StateRow, b: StateRow): number {
  const unknown = Number(a.person === null) - Number(b.person === null);
  return (
    unknown ||
    collator.compare(a.person?.lastName ?? '', b.person?.lastName ?? '') ||
    collator.compare(a.person?.firstName ?? '', b.person?.firstName ?? '') ||
    a.studentId.localeCompare(b.studentId)
  );
}

const fullName = (person: Person | null): string =>
  person ? `${person.firstName} ${person.lastName}` : '';
