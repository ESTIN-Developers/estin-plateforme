import { Injectable } from '@nestjs/common';
import type { FieldError } from '@estin/shell-errors';
import { academicYearOf } from '../common/academic-year.js';
import { isAdmin, isTeacher, type Caller } from '../common/caller.js';
import { Clock } from '../common/clock.js';
import { assertUuid, assertValid, moduleError, notFound } from '../common/errors.js';
import { PrismaService, type Tx } from '../database/prisma.service.js';
import { Prisma, type Subject } from '../generated/prisma/client.js';
import { notify } from '../notifications/notifications.service.js';
import { ReferenceData } from '../reference/reference-data.js';
import type { Specialty } from '../reference/specialties.js';
import type { SubjectStatus } from '../subjects/subject-rules.js';
import { UNKNOWN_SUBJECT, lockSubject } from '../subjects/subject-status.js';
import {
  APPLICATION_STATUSES,
  readApplication,
  readRejection,
  readSettings,
  type ApplicationSettings,
  type ApplicationStatus,
  type AutoReason,
} from './application-rules.js';
import {
  UNKNOWN_APPLICATION,
  hasActiveAssignment,
  leavePending,
  lockStudent,
} from './application-status.js';

export interface ApplicationQuery {
  status?: string;
  subjectId?: string;
}

export interface ApplicationView {
  id: string;
  subjectId: string;
  subjectTitle: string;
  subjectStatus: SubjectStatus;
  supervisorId: string;
  studentId: string;
  motivation: string;
  status: ApplicationStatus;
  reason: string | null;
  autoReason: AutoReason | null;
  decidedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

type ApplicationWithSubject = Prisma.ApplicationGetPayload<{ include: { subject: true } }>;

const LIMIT_KEY = 'max_applications';

function toView(application: ApplicationWithSubject): ApplicationView {
  const { subject } = application;
  return {
    id: application.id,
    subjectId: subject.id,
    subjectTitle: subject.title,
    subjectStatus: subject.status as SubjectStatus,
    supervisorId: subject.supervisorId,
    studentId: application.studentId,
    motivation: application.motivation,
    status: application.status as ApplicationStatus,
    reason: application.reason,
    autoReason: application.autoReason as AutoReason | null,
    decidedAt: application.decidedAt?.toISOString() ?? null,
    createdAt: application.createdAt.toISOString(),
    updatedAt: application.updatedAt.toISOString(),
  };
}

function statusErrors(status: string | undefined): FieldError[] {
  if (!status || (APPLICATION_STATUSES as readonly string[]).includes(status)) return [];
  return [{ path: 'query.status', rule: 'NOT_ALLOWED', message: 'Ce filtre est invalide.' }];
}

/**
 * Un sujet d'une autre année, non publié ou fermé à la spécialité de l'étudiant n'existe pas pour
 * lui ; un sujet complet se voit, mais ne se demande plus.
 */
function assertOpenTo(
  subject: Subject | null,
  specialty: Specialty | null,
  academicYear: string,
): asserts subject is Subject {
  if (
    !subject ||
    subject.academicYear !== academicYear ||
    (specialty !== null && !subject.specialties.includes(specialty)) ||
    (subject.status !== 'approved' && subject.status !== 'closed')
  ) {
    throw notFound(UNKNOWN_SUBJECT);
  }
  if (subject.status === 'closed') {
    throw moduleError(
      409,
      'SUBJECT_CLOSED',
      "Ce sujet est complet : il n'accepte plus de candidatures.",
    );
  }
}

/** Candidatures des étudiants aux sujets : dépôt, retrait, refus et limite par étudiant. */
@Injectable()
export class ApplicationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reference: ReferenceData,
    private readonly clock: Clock,
  ) {}

  /**
   * - étudiant : les siennes, toutes années ;
   * - enseignant : celles de ses sujets de l'année ;
   * - scolarité : toutes celles de l'année.
   */
  async list(caller: Caller, query: ApplicationQuery): Promise<ApplicationView[]> {
    assertValid(statusErrors(query.status));
    const academicYear = this.currentYear();
    const where: Prisma.ApplicationWhereInput = {};
    if (query.status) where.status = query.status;
    if (query.subjectId) {
      assertUuid(query.subjectId, UNKNOWN_SUBJECT);
      where.subjectId = query.subjectId;
    }
    if (isAdmin(caller)) where.subject = { academicYear };
    else if (isTeacher(caller)) where.subject = { academicYear, supervisorId: caller.personId };
    else where.studentId = caller.personId;

    const applications = await this.prisma.application.findMany({
      where,
      include: { subject: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    });
    return applications.map(toView);
  }

  async get(caller: Caller, id: string): Promise<ApplicationView> {
    const application = await this.find(this.prisma, id);
    const { studentId, subject } = application;
    if (!isAdmin(caller) && ![studentId, subject.supervisorId].includes(caller.personId)) {
      throw notFound(UNKNOWN_APPLICATION);
    }
    return toView(application);
  }

  /** Candidature à un sujet validé de l'année ; l'encadrant est prévenu. */
  async apply(caller: Caller, body: unknown): Promise<ApplicationView> {
    const { subjectId, motivation } = readApplication(body);
    assertUuid(subjectId, UNKNOWN_SUBJECT);
    const specialty = await this.reference.specialtyOf(caller);
    const studentId = caller.personId;

    return this.prisma.$transaction(async (tx) => {
      await lockStudent(tx, studentId);
      const subject = await lockSubject(tx, subjectId);
      assertOpenTo(subject, specialty, this.currentYear());
      if (await hasActiveAssignment(tx, studentId)) {
        throw moduleError(
          409,
          'STUDENT_ALREADY_ASSIGNED',
          'Vous avez déjà une affectation : vous ne pouvez plus candidater.',
        );
      }
      await this.assertUnderLimit(tx, studentId);
      if (await tx.application.count({ where: { subjectId: subject.id, studentId } })) {
        throw moduleError(409, 'APPLICATION_EXISTS', 'Vous avez déjà candidaté à ce sujet.');
      }

      const application = await tx.application.create({
        data: { subjectId: subject.id, studentId, motivation },
        include: { subject: true },
      });
      await notify(tx, {
        recipientId: subject.supervisorId,
        type: 'application_received',
        params: {
          subjectId: subject.id,
          title: subject.title,
          applicationId: application.id,
          studentId,
        },
        link: `/sujets/${subject.id}`,
      });
      return toView(application);
    });
  }

  async withdraw(caller: Caller, id: string): Promise<ApplicationView> {
    return this.prisma.$transaction(async (tx) => {
      const { studentId } = await this.find(tx, id);
      if (studentId !== caller.personId) throw notFound(UNKNOWN_APPLICATION);
      await leavePending(tx, id, { status: 'withdrawn', updatedAt: this.clock.now() });
      return toView(await this.find(tx, id));
    });
  }

  /** Refus par l'encadrant du sujet ; l'étudiant est prévenu. */
  async reject(caller: Caller, id: string, body: unknown): Promise<ApplicationView> {
    const { reason } = readRejection(body);
    return this.prisma.$transaction(async (tx) => {
      const { subject, studentId } = await this.find(tx, id);
      if (subject.supervisorId !== caller.personId) throw notFound(UNKNOWN_APPLICATION);
      const now = this.clock.now();
      await leavePending(tx, id, { status: 'rejected', reason, decidedAt: now, updatedAt: now });
      await notify(tx, {
        recipientId: studentId,
        type: 'application_rejected',
        params: { subjectId: subject.id, title: subject.title, ...(reason ? { reason } : {}) },
        link: '/candidatures',
      });
      return toView(await this.find(tx, id));
    });
  }

  /** Lisibles par tous : l'étudiant voit la limite qui s'applique à lui. */
  settings(): Promise<ApplicationSettings> {
    return this.readLimit(this.prisma);
  }

  /** Les candidatures déjà envoyées au-delà d'une nouvelle limite sont conservées. */
  async saveSettings(caller: Caller, body: unknown): Promise<ApplicationSettings> {
    const settings = readSettings(body);
    const data = {
      value: settings.maxApplications ?? Prisma.JsonNull,
      updatedBy: caller.personId,
      updatedAt: this.clock.now(),
    };
    await this.prisma.setting.upsert({
      where: { key: LIMIT_KEY },
      create: { key: LIMIT_KEY, ...data },
      update: data,
    });
    return settings;
  }

  private currentYear(): string {
    return academicYearOf(this.clock.now());
  }

  private async find(db: Tx, id: string): Promise<ApplicationWithSubject> {
    assertUuid(id, UNKNOWN_APPLICATION);
    const application = await db.application.findUnique({
      where: { id },
      include: { subject: true },
    });
    if (!application) throw notFound(UNKNOWN_APPLICATION);
    return application;
  }

  // TODO(scolarité) : aucune limite tant que l'ESTIN n'en a pas fixé une.
  private async readLimit(db: Tx): Promise<ApplicationSettings> {
    const setting = await db.setting.findUnique({ where: { key: LIMIT_KEY } });
    return { maxApplications: typeof setting?.value === 'number' ? setting.value : null };
  }

  private async assertUnderLimit(tx: Tx, studentId: string): Promise<void> {
    const { maxApplications } = await this.readLimit(tx);
    if (maxApplications === null) return;
    const pending = await tx.application.count({ where: { studentId, status: 'pending' } });
    if (pending >= maxApplications) {
      throw moduleError(
        409,
        'APPLICATION_LIMIT_REACHED',
        `Vous avez atteint la limite de ${maxApplications} candidatures en attente. Retirez-en une pour en envoyer une autre.`,
      );
    }
  }
}
