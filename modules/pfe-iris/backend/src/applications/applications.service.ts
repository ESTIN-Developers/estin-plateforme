import { HttpStatus, Injectable } from '@nestjs/common';
import { hasAnyRole } from '@estin/identity-auth';
import { AuditService } from '../audit/audit.service.js';
import type { RequestCaller } from '../common/caller.decorator.js';
import { loadConfig } from '../common/config.js';
import { PfeIrisErrorCode, pfeIrisError } from '../common/errors.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { isUuid } from '../subjects/subjects.types.js';
import {
  APPLICATION_ACTIVE_STATUSES,
  toApplicationResponse,
  type ApplicationCreateInput,
  type ApplicationDecisionInput,
  type ApplicationListQuery,
  type ApplicationListResponse,
  type ApplicationResponse,
} from './applications.types.js';

const NOT_FOUND_APPLICATION = 'Candidature introuvable.';
const NOT_FOUND_SUBJECT = 'Sujet introuvable.';

@Injectable()
export class ApplicationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  async list(caller: RequestCaller, query: ApplicationListQuery): Promise<ApplicationListResponse> {
    const emptyPage = (): ApplicationListResponse => ({
      data: [],
      pagination: { page: query.page, pageSize: query.pageSize, total: 0, totalPages: 1 },
    });

    if (query.subjectId && !isUuid(query.subjectId)) {
      return emptyPage();
    }

    const andConditions: Prisma.ApplicationWhereInput[] = [];
    const admin = hasAnyRole(caller.user, 'administration');
    const teacher = hasAnyRole(caller.user, 'teacher', 'department-head');

    if (admin) {
      if (query.studentId) andConditions.push({ studentId: query.studentId });
    } else if (teacher) {
      andConditions.push({ subject: { supervisorId: caller.user.personId } });
      if (query.studentId) andConditions.push({ studentId: query.studentId });
    } else {
      // Étudiant : uniquement ses propres candidatures.
      if (query.studentId && query.studentId !== caller.user.personId) {
        return emptyPage();
      }
      andConditions.push({ studentId: caller.user.personId });
    }

    if (query.status) andConditions.push({ status: query.status });
    if (query.subjectId) andConditions.push({ subjectId: query.subjectId });

    const where: Prisma.ApplicationWhereInput =
      andConditions.length > 0 ? { AND: andConditions } : {};
    const skip = (query.page - 1) * query.pageSize;

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.application.count({ where }),
      this.prisma.application.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.pageSize,
      }),
    ]);

    return {
      data: rows.map(toApplicationResponse),
      pagination: {
        page: query.page,
        pageSize: query.pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
      },
    };
  }

  async create(
    caller: RequestCaller,
    subjectId: string,
    input: ApplicationCreateInput,
  ): Promise<ApplicationResponse> {
    if (!isUuid(subjectId)) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        NOT_FOUND_SUBJECT,
      );
    }

    const maxApplications = loadConfig().maxApplicationsPerStudent;

    const created = await this.prisma.$transaction(async (tx) => {
      const subject = await tx.subject.findUnique({
        where: { id: subjectId },
        select: { id: true, status: true, academicYearId: true },
      });

      if (!subject) {
        throw pfeIrisError(
          HttpStatus.NOT_FOUND,
          PfeIrisErrorCode.RESOURCE_NOT_FOUND,
          NOT_FOUND_SUBJECT,
        );
      }

      if (subject.status === 'closed') {
        throw pfeIrisError(
          HttpStatus.CONFLICT,
          PfeIrisErrorCode.INVALID_TRANSITION,
          "Ce sujet est clôturé et n'accepte plus de candidatures.",
        );
      }

      if (subject.status !== 'validated') {
        throw pfeIrisError(
          HttpStatus.NOT_FOUND,
          PfeIrisErrorCode.RESOURCE_NOT_FOUND,
          NOT_FOUND_SUBJECT,
        );
      }

      // Verrou transactionnel sur (étudiant, année) pour sérialiser le quota et les doublons.
      const lockKey = `student-app:${caller.user.personId}:${subject.academicYearId}`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`;

      const existingAssignment = await tx.assignment.findFirst({
        where: {
          studentId: caller.user.personId,
          academicYearId: subject.academicYearId,
          status: 'active',
        },
        select: { id: true },
      });
      if (existingAssignment) {
        throw pfeIrisError(
          HttpStatus.CONFLICT,
          PfeIrisErrorCode.INVALID_TRANSITION,
          'Vous disposez déjà d’une affectation active pour cette année universitaire.',
        );
      }

      const duplicate = await tx.application.findFirst({
        where: {
          subjectId,
          studentId: caller.user.personId,
          status: { in: [...APPLICATION_ACTIVE_STATUSES] },
        },
        select: { id: true },
      });
      if (duplicate) {
        throw pfeIrisError(
          HttpStatus.CONFLICT,
          PfeIrisErrorCode.INVALID_TRANSITION,
          'Vous avez déjà une candidature active pour ce sujet.',
        );
      }

      const activeCount = await tx.application.count({
        where: {
          studentId: caller.user.personId,
          status: { in: [...APPLICATION_ACTIVE_STATUSES] },
          subject: { academicYearId: subject.academicYearId },
        },
      });
      if (activeCount >= maxApplications) {
        throw pfeIrisError(
          HttpStatus.CONFLICT,
          PfeIrisErrorCode.QUOTA_EXCEEDED,
          `Vous avez atteint le nombre maximal de candidatures actives (${maxApplications}).`,
        );
      }

      const application = await tx.application.create({
        data: {
          subjectId,
          studentId: caller.user.personId,
          motivation: input.motivation,
          status: 'pending',
        },
      });

      await this.audit.record(
        {
          actorId: caller.user.personId,
          action: 'application.created',
          entity: 'application',
          entityId: application.id,
          details: { subjectId, academicYearId: subject.academicYearId },
        },
        tx,
      );

      return application;
    });

    return toApplicationResponse(created);
  }

  async withdraw(caller: RequestCaller, id: string): Promise<ApplicationResponse> {
    if (!isUuid(id)) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        NOT_FOUND_APPLICATION,
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.application.findUnique({ where: { id } });
      if (!existing || existing.studentId !== caller.user.personId) {
        throw pfeIrisError(
          HttpStatus.NOT_FOUND,
          PfeIrisErrorCode.RESOURCE_NOT_FOUND,
          NOT_FOUND_APPLICATION,
        );
      }

      const result = await tx.application.updateMany({
        where: { id, status: 'pending' },
        data: { status: 'withdrawn' },
      });
      if (result.count === 0) {
        throw pfeIrisError(
          HttpStatus.CONFLICT,
          PfeIrisErrorCode.INVALID_TRANSITION,
          'Seule une candidature en attente peut être retirée.',
        );
      }

      const application = await tx.application.findUniqueOrThrow({ where: { id } });

      await this.audit.record(
        {
          actorId: caller.user.personId,
          action: 'application.withdrawn',
          entity: 'application',
          entityId: application.id,
          details: { subjectId: application.subjectId },
        },
        tx,
      );

      return application;
    });

    return toApplicationResponse(updated);
  }

  async decide(
    caller: RequestCaller,
    id: string,
    input: ApplicationDecisionInput,
  ): Promise<ApplicationResponse> {
    if (!isUuid(id)) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        NOT_FOUND_APPLICATION,
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.application.findUnique({
        where: { id },
        include: { subject: { select: { supervisorId: true } } },
      });
      if (!existing || existing.subject.supervisorId !== caller.user.personId) {
        throw pfeIrisError(
          HttpStatus.NOT_FOUND,
          PfeIrisErrorCode.RESOURCE_NOT_FOUND,
          NOT_FOUND_APPLICATION,
        );
      }

      const result = await tx.application.updateMany({
        where: { id, status: 'pending' },
        data: {
          status: input.decision,
          decidedBy: caller.user.personId,
          decidedAt: new Date(),
        },
      });
      if (result.count === 0) {
        throw pfeIrisError(
          HttpStatus.CONFLICT,
          PfeIrisErrorCode.INVALID_TRANSITION,
          'Seule une candidature en attente peut être acceptée ou refusée.',
        );
      }

      const application = await tx.application.findUniqueOrThrow({ where: { id } });

      await this.audit.record(
        {
          actorId: caller.user.personId,
          action: 'application.decided',
          entity: 'application',
          entityId: application.id,
          details: {
            decision: input.decision,
            subjectId: application.subjectId,
            ...(input.comment ? { comment: input.comment } : {}),
          },
        },
        tx,
      );

      return application;
    });

    const decisionLabel = input.decision === 'accepted' ? 'acceptée' : 'refusée';
    await this.notifications.notify(updated.studentId, {
      type: 'application.decided',
      message: `Votre candidature a été ${decisionLabel}.`,
      link: '/pfe-iris/candidatures',
    });

    return toApplicationResponse(updated);
  }
}
