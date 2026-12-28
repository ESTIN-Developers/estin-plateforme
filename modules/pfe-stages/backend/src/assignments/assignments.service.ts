import { Injectable } from '@nestjs/common';
import {
  UNKNOWN_APPLICATION,
  applicationStatusConflict,
  hasActiveAssignment,
  leavePending,
  lockStudent,
} from '../applications/application-status.js';
import type { AutoReason } from '../applications/application-rules.js';
import { recordAudit } from '../audit/audit.js';
import { academicYearOf } from '../common/academic-year.js';
import { isAdmin, isTeacher, type Caller } from '../common/caller.js';
import { Clock } from '../common/clock.js';
import { assertUuid, moduleError, notFound, validationFailed } from '../common/errors.js';
import { PrismaService, type Tx } from '../database/prisma.service.js';
import { lockPfeFile } from '../documents/pfe-file.js';
import type { Prisma, Subject } from '../generated/prisma/client.js';
import { notify } from '../notifications/notifications.service.js';
import { UNKNOWN_SUBJECT, lockSubject, setSubjectStatus } from '../subjects/subject-status.js';
import {
  readAcceptance,
  readCancellation,
  readChange,
  type AssignmentStatus,
} from './assignment-rules.js';

export interface AssignmentView {
  id: string;
  studentId: string;
  subjectId: string;
  subjectTitle: string;
  supervisorId: string;
  academicYear: string;
  /** Candidature acceptée ; `null` après un changement fait par la scolarité. */
  applicationId: string | null;
  status: AssignmentStatus;
  assignedBy: string;
  /** Motif du changement qui l'a créée, ou de son annulation. */
  reason: string | null;
  cancelledBy: string | null;
  cancelledAt: string | null;
  createdAt: string;
}

type AssignmentWithSubject = Prisma.AssignmentGetPayload<{ include: { subject: true } }>;

const UNKNOWN_ASSIGNMENT = "Cette affectation n'existe pas.";

const capacityReached = () =>
  moduleError(
    409,
    'SUBJECT_CAPACITY_REACHED',
    'Ce sujet a déjà tous ses étudiants. Actualisez la page.',
  );

function toView(assignment: AssignmentWithSubject): AssignmentView {
  const { subject } = assignment;
  return {
    id: assignment.id,
    studentId: assignment.studentId,
    subjectId: subject.id,
    subjectTitle: subject.title,
    supervisorId: subject.supervisorId,
    academicYear: subject.academicYear,
    applicationId: assignment.applicationId,
    status: assignment.status as AssignmentStatus,
    assignedBy: assignment.assignedBy,
    reason: assignment.reason,
    cancelledBy: assignment.cancelledBy,
    cancelledAt: assignment.cancelledAt?.toISOString() ?? null,
    createdAt: assignment.createdAt.toISOString(),
  };
}

const countAssigned = (tx: Tx, subjectId: string) =>
  tx.assignment.count({ where: { subjectId, status: 'active' } });

/**
 * Verrouille des sujets dans l'ordre de leurs identifiants, pour que deux transactions ne
 * s'attendent jamais en croix, puis les rend par identifiant.
 */
async function lockSubjects(tx: Tx, ids: string[]): Promise<(id: string) => Subject> {
  const locked = new Map<string, Subject>();
  for (const id of [...new Set(ids)].sort()) {
    const subject = await lockSubject(tx, id);
    if (subject) locked.set(id, subject);
  }
  return (id) => {
    const subject = locked.get(id);
    if (!subject) throw notFound(UNKNOWN_SUBJECT);
    return subject;
  };
}

async function assertFreePlace(tx: Tx, subject: Subject): Promise<void> {
  if (subject.status === 'closed') throw capacityReached();
  if (subject.status !== 'approved') {
    throw moduleError(
      409,
      'SUBJECT_STATUS_INVALID',
      "Ce sujet n'est pas validé : aucun étudiant ne peut y être affecté.",
    );
  }
  if ((await countAssigned(tx, subject.id)) >= subject.capacity) throw capacityReached();
}

/** L'affectation que la scolarité peut encore annuler ou changer, verrouillée. */
async function lockModifiable(tx: Tx, id: string): Promise<void> {
  const assignment = await lockPfeFile(tx, id);
  if (!assignment) throw notFound(UNKNOWN_ASSIGNMENT);
  if (assignment.status !== 'active') {
    throw moduleError(409, 'ASSIGNMENT_STATUS_INVALID', 'Cette affectation est déjà annulée.');
  }
  if (assignment.defense) {
    throw moduleError(
      409,
      'DEFENSE_SCHEDULED',
      "La soutenance de cet étudiant est programmée : déprogrammez-la avant de modifier l'affectation.",
    );
  }
}

/**
 * Affectations : acceptation d'une candidature par l'encadrant, annulation et changement par la
 * scolarité. Une transaction couvre l'affectation, les candidatures et le statut du sujet : un
 * étudiant a au plus une affectation active, un sujet ne dépasse jamais sa capacité et se ferme
 * quand il l'atteint.
 */
@Injectable()
export class AssignmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {}

  /**
   * - étudiant : les siennes, annulées comprises ;
   * - enseignant : ses étudiants de l'année ;
   * - scolarité : toutes celles de l'année.
   * Hors étudiant, les annulées ne sont rendues qu'avec `includeCancelled`.
   */
  async list(caller: Caller, includeCancelled: boolean): Promise<AssignmentView[]> {
    const academicYear = academicYearOf(this.clock.now());
    const where: Prisma.AssignmentWhereInput = {};
    if (isAdmin(caller) || isTeacher(caller)) {
      where.subject = isAdmin(caller)
        ? { academicYear }
        : { academicYear, supervisorId: caller.personId };
      if (!includeCancelled) where.status = 'active';
    } else {
      where.studentId = caller.personId;
    }

    const assignments = await this.prisma.assignment.findMany({
      where,
      include: { subject: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    });
    return assignments.map(toView);
  }

  /**
   * L'encadrant accepte une candidature à l'un de ses sujets. Les autres candidatures en attente de
   * l'étudiant sont refusées ; le sujet qui atteint sa capacité se ferme.
   */
  async accept(caller: Caller, body: unknown): Promise<AssignmentView> {
    const { applicationId } = readAcceptance(body);
    assertUuid(applicationId, UNKNOWN_APPLICATION);

    return this.prisma.$transaction(async (tx) => {
      // L'étudiant et le sujet d'une candidature ne changent pas : lus avant les verrous.
      const target = await tx.application.findUnique({ where: { id: applicationId } });
      if (!target) throw notFound(UNKNOWN_APPLICATION);
      const { studentId, subjectId } = target;
      await lockStudent(tx, studentId);
      // L'affectation refuse aussi les candidatures de l'étudiant à d'autres sujets : sans leurs
      // verrous, deux sujets qui se remplissent en même temps s'interbloquent.
      const pending = await tx.application.findMany({
        where: { studentId, status: 'pending' },
        select: { subjectId: true },
      });
      const locked = await lockSubjects(tx, [
        subjectId,
        ...pending.map((application) => application.subjectId),
      ]);
      const subject = locked(subjectId);
      if (subject.supervisorId !== caller.personId) throw notFound(UNKNOWN_APPLICATION);
      const application = await tx.application.findUniqueOrThrow({ where: { id: applicationId } });
      if (application.status !== 'pending') throw applicationStatusConflict();
      if (await hasActiveAssignment(tx, studentId)) {
        throw moduleError(
          409,
          'STUDENT_ALREADY_ASSIGNED',
          'Cet étudiant est déjà affecté à un sujet.',
        );
      }
      await assertFreePlace(tx, subject);

      const now = this.clock.now();
      const decision = { decidedAt: now, updatedAt: now };
      await leavePending(tx, applicationId, { status: 'accepted', ...decision });
      await tx.application.updateMany({
        where: { studentId, status: 'pending' },
        data: {
          status: 'rejected',
          autoReason: 'student_assigned' satisfies AutoReason,
          ...decision,
        },
      });
      const assignment = await tx.assignment.create({
        data: { studentId, subjectId: subject.id, applicationId, assignedBy: caller.personId },
        include: { subject: true },
      });
      await recordAudit(tx, {
        actorId: caller.personId,
        action: 'assignment_created',
        entityType: 'assignment',
        entityId: assignment.id,
        details: { studentId, subjectId: subject.id, title: subject.title },
      });
      await notify(tx, {
        recipientId: studentId,
        type: 'application_accepted',
        params: { subjectId: subject.id, title: subject.title },
        link: '/candidatures',
      });
      await this.closeIfFull(tx, caller, subject);
      return toView(assignment);
    });
  }

  /** La scolarité annule une affectation ; un sujet complet se rouvre. L'étudiant est prévenu. */
  async cancel(caller: Caller, id: string, body: unknown): Promise<AssignmentView> {
    const { reason } = readCancellation(body);
    return this.prisma.$transaction(async (tx) => {
      const { studentId, subjectId } = await this.find(tx, id);
      await lockStudent(tx, studentId);
      const locked = await lockSubjects(tx, [subjectId]);
      const subject = locked(subjectId);
      await lockModifiable(tx, id);

      const cancelled = await this.release(tx, caller, id, subject, reason);
      const details = { subjectId, title: subject.title, reason };
      await recordAudit(tx, {
        actorId: caller.personId,
        action: 'assignment_cancelled',
        entityType: 'assignment',
        entityId: id,
        details: { studentId, ...details },
      });
      await notify(tx, {
        recipientId: studentId,
        type: 'assignment_cancelled',
        params: details,
        link: '/candidatures',
      });
      return toView(cancelled);
    });
  }

  /**
   * La scolarité déplace un étudiant vers un autre sujet validé de la même année. L'ancienne affectation est annulée
   * et conservée ; la capacité du nouveau sujet s'applique. L'étudiant est prévenu.
   */
  async change(caller: Caller, id: string, body: unknown): Promise<AssignmentView> {
    const { subjectId, reason } = readChange(body);
    assertUuid(subjectId, UNKNOWN_SUBJECT);
    return this.prisma.$transaction(async (tx) => {
      const current = await this.find(tx, id);
      if (current.subjectId === subjectId) {
        throw validationFailed([
          { path: 'subjectId', rule: 'NOT_ALLOWED', message: 'Choisissez un autre sujet.' },
        ]);
      }
      const { studentId } = current;
      await lockStudent(tx, studentId);
      const locked = await lockSubjects(tx, [current.subjectId, subjectId]);
      const previous = locked(current.subjectId);
      const next = locked(subjectId);
      if (next.academicYear !== previous.academicYear) {
        throw validationFailed([
          {
            path: 'subjectId',
            rule: 'NOT_ALLOWED',
            message: `Choisissez un sujet de l'année ${previous.academicYear}.`,
          },
        ]);
      }
      await lockModifiable(tx, id);
      await assertFreePlace(tx, next);

      await this.release(tx, caller, id, previous, reason);
      const assignment = await tx.assignment.create({
        data: { studentId, subjectId, assignedBy: caller.personId, reason },
        include: { subject: true },
      });
      const details = { subjectId, title: next.title, previousTitle: previous.title, reason };
      // Une seule entrée, sur la nouvelle affectation : le changement est une seule décision.
      await recordAudit(tx, {
        actorId: caller.personId,
        action: 'assignment_changed',
        entityType: 'assignment',
        entityId: assignment.id,
        details: { studentId, previousAssignmentId: id, ...details },
      });
      await notify(tx, {
        recipientId: studentId,
        type: 'assignment_changed',
        params: details,
        link: '/candidatures',
      });
      await this.closeIfFull(tx, caller, next);
      return toView(assignment);
    });
  }

  private async find(tx: Tx, id: string): Promise<AssignmentWithSubject> {
    assertUuid(id, UNKNOWN_ASSIGNMENT);
    const assignment = await tx.assignment.findUnique({
      where: { id },
      include: { subject: true },
    });
    if (!assignment) throw notFound(UNKNOWN_ASSIGNMENT);
    return assignment;
  }

  /** Annule une affectation verrouillée et rend sa place au sujet. */
  private async release(
    tx: Tx,
    caller: Caller,
    id: string,
    subject: Subject,
    reason: string,
  ): Promise<AssignmentWithSubject> {
    const now = this.clock.now();
    const cancelled = await tx.assignment.update({
      where: { id },
      data: { status: 'cancelled', reason, cancelledBy: caller.personId, cancelledAt: now },
      include: { subject: true },
    });
    if (subject.status === 'closed') {
      await setSubjectStatus(tx, {
        subject,
        status: 'approved',
        actorId: caller.personId,
        reason: null,
        now,
      });
    }
    return cancelled;
  }

  /** Ferme un sujet qui vient d'atteindre sa capacité et refuse ses candidatures en attente. */
  private async closeIfFull(tx: Tx, caller: Caller, subject: Subject): Promise<void> {
    if ((await countAssigned(tx, subject.id)) < subject.capacity) return;
    const now = this.clock.now();
    await setSubjectStatus(tx, {
      subject,
      status: 'closed',
      actorId: caller.personId,
      reason: null,
      now,
    });
    const autoReason: AutoReason = 'subject_full';
    const refused = await tx.application.updateManyAndReturn({
      where: { subjectId: subject.id, status: 'pending' },
      data: { status: 'rejected', autoReason, decidedAt: now, updatedAt: now },
    });
    for (const { studentId } of refused) {
      await notify(tx, {
        recipientId: studentId,
        type: 'application_rejected',
        params: { subjectId: subject.id, title: subject.title, autoReason },
        link: '/candidatures',
      });
    }
  }
}
