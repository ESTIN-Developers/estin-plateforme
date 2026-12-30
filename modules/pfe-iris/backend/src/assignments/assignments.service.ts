import { HttpStatus, Injectable } from '@nestjs/common';
import { hasAnyRole } from '@estin/identity-auth';
import { AuditService } from '../audit/audit.service.js';
import type { RequestCaller } from '../common/caller.decorator.js';
import { PfeIrisErrorCode, pfeIrisError } from '../common/errors.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { isUuid } from '../subjects/subjects.types.js';
import {
  toAssignmentResponse,
  type AssignmentCancelInput,
  type AssignmentCreateInput,
  type AssignmentListQuery,
  type AssignmentListResponse,
  type AssignmentResponse,
} from './assignments.types.js';

const NOT_FOUND_APPLICATION = 'Candidature introuvable.';
const NOT_FOUND_ASSIGNMENT = 'Affectation introuvable.';

@Injectable()
export class AssignmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  async list(caller: RequestCaller, query: AssignmentListQuery): Promise<AssignmentListResponse> {
    const emptyPage = (): AssignmentListResponse => ({
      data: [],
      pagination: { page: query.page, pageSize: query.pageSize, total: 0, totalPages: 1 },
    });

    if (query.subjectId && !isUuid(query.subjectId)) {
      return emptyPage();
    }

    const andConditions: Prisma.AssignmentWhereInput[] = [];
    const admin = hasAnyRole(caller.user, 'administration');
    const teacher = hasAnyRole(caller.user, 'teacher', 'department-head');

    if (admin) {
      // L'administration consulte toutes les affectations.
    } else if (teacher) {
      andConditions.push({ supervisorId: caller.user.personId });
    } else {
      andConditions.push({ studentId: caller.user.personId });
    }

    if (query.status) andConditions.push({ status: query.status });
    if (query.academicYearId) andConditions.push({ academicYearId: query.academicYearId });
    if (query.subjectId) andConditions.push({ subjectId: query.subjectId });

    const where: Prisma.AssignmentWhereInput =
      andConditions.length > 0 ? { AND: andConditions } : {};
    const skip = (query.page - 1) * query.pageSize;

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.assignment.count({ where }),
      this.prisma.assignment.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.pageSize,
      }),
    ]);

    return {
      data: rows.map(toAssignmentResponse),
      pagination: {
        page: query.page,
        pageSize: query.pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
      },
    };
  }

  async create(caller: RequestCaller, input: AssignmentCreateInput): Promise<AssignmentResponse> {
    const created = await this.prisma.$transaction(async (tx) => {
      const initial = await tx.application.findUnique({
        where: { id: input.applicationId },
        include: {
          subject: {
            select: {
              id: true,
              supervisorId: true,
              academicYearId: true,
              status: true,
              capacity: true,
            },
          },
        },
      });

      if (!initial || initial.subject.supervisorId !== caller.user.personId) {
        throw pfeIrisError(
          HttpStatus.NOT_FOUND,
          PfeIrisErrorCode.RESOURCE_NOT_FOUND,
          NOT_FOUND_APPLICATION,
        );
      }

      // Verrous transactionnels pris dans un ordre déterministe pour éviter tout deadlock
      // entre des affectations concurrentes sur un même étudiant ou un même sujet.
      const lockKeys = [
        `student-assignment:${initial.studentId}:${initial.subject.academicYearId}`,
        `subject-capacity:${initial.subject.id}`,
      ].sort();
      for (const lockKey of lockKeys) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`;
      }

      const application = await tx.application.findUnique({
        where: { id: input.applicationId },
        include: {
          subject: {
            select: {
              id: true,
              supervisorId: true,
              academicYearId: true,
              status: true,
              capacity: true,
            },
          },
        },
      });

      if (!application || application.subject.supervisorId !== caller.user.personId) {
        throw pfeIrisError(
          HttpStatus.NOT_FOUND,
          PfeIrisErrorCode.RESOURCE_NOT_FOUND,
          NOT_FOUND_APPLICATION,
        );
      }

      if (application.status !== 'accepted') {
        throw pfeIrisError(
          HttpStatus.CONFLICT,
          PfeIrisErrorCode.INVALID_TRANSITION,
          'Seule une candidature acceptée peut donner lieu à une affectation.',
        );
      }

      if (application.subject.status === 'closed') {
        throw pfeIrisError(
          HttpStatus.CONFLICT,
          PfeIrisErrorCode.INVALID_TRANSITION,
          "Ce sujet est clôturé et n'accepte plus de nouvelles affectations.",
        );
      }

      if (application.subject.status !== 'validated') {
        throw pfeIrisError(
          HttpStatus.CONFLICT,
          PfeIrisErrorCode.INVALID_TRANSITION,
          'Seul un sujet validé peut recevoir une affectation.',
        );
      }

      const existingAssignment = await tx.assignment.findFirst({
        where: {
          studentId: application.studentId,
          academicYearId: application.subject.academicYearId,
          status: 'active',
        },
        select: { id: true },
      });
      if (existingAssignment) {
        throw pfeIrisError(
          HttpStatus.CONFLICT,
          PfeIrisErrorCode.INVALID_TRANSITION,
          'Cet étudiant possède déjà une affectation active pour cette année universitaire.',
        );
      }

      if (application.subject.capacity !== null) {
        const activeCount = await tx.assignment.count({
          where: {
            subjectId: application.subject.id,
            status: 'active',
          },
        });
        if (activeCount >= application.subject.capacity) {
          throw pfeIrisError(
            HttpStatus.CONFLICT,
            PfeIrisErrorCode.CAPACITY_EXCEEDED,
            `La capacité maximale du sujet (${application.subject.capacity}) est atteinte.`,
          );
        }
      }

      const assignment = await tx.assignment.create({
        data: {
          subjectId: application.subject.id,
          studentId: application.studentId,
          supervisorId: application.subject.supervisorId,
          academicYearId: application.subject.academicYearId,
          status: 'active',
        },
      });

      // Les autres candidatures pending de l'étudiant sur la même année deviennent withdrawn.
      // Les autres candidatures accepted restent intactes mais ne pourront plus être affectées.
      const withdrawn = await tx.application.updateMany({
        where: {
          studentId: application.studentId,
          id: { not: application.id },
          status: 'pending',
          subject: { academicYearId: application.subject.academicYearId },
        },
        data: { status: 'withdrawn' },
      });

      await this.audit.record(
        {
          actorId: caller.user.personId,
          action: 'assignment.created',
          entity: 'assignment',
          entityId: assignment.id,
          details: {
            applicationId: application.id,
            subjectId: assignment.subjectId,
            studentId: assignment.studentId,
            academicYearId: assignment.academicYearId,
            withdrawnPendingCount: withdrawn.count,
          },
        },
        tx,
      );

      return assignment;
    });

    await this.notifications.notify(created.studentId, {
      type: 'assignment.created',
      message: 'Votre affectation PFE a été confirmée.',
      link: `/pfe-iris/dossiers/${created.id}`,
    });

    return toAssignmentResponse(created);
  }

  async cancel(
    caller: RequestCaller,
    id: string,
    input: AssignmentCancelInput,
  ): Promise<AssignmentResponse> {
    if (!isUuid(id)) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        NOT_FOUND_ASSIGNMENT,
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.assignment.findUnique({ where: { id } });
      if (!existing) {
        throw pfeIrisError(
          HttpStatus.NOT_FOUND,
          PfeIrisErrorCode.RESOURCE_NOT_FOUND,
          NOT_FOUND_ASSIGNMENT,
        );
      }

      const result = await tx.assignment.updateMany({
        where: { id, status: 'active' },
        data: {
          status: 'cancelled',
          cancelledReason: input.reason,
        },
      });
      if (result.count === 0) {
        throw pfeIrisError(
          HttpStatus.CONFLICT,
          PfeIrisErrorCode.INVALID_TRANSITION,
          'Seule une affectation active peut être annulée.',
        );
      }

      const assignment = await tx.assignment.findUniqueOrThrow({ where: { id } });

      await this.audit.record(
        {
          actorId: caller.user.personId,
          action: 'assignment.cancelled',
          entity: 'assignment',
          entityId: assignment.id,
          details: {
            reason: input.reason,
            subjectId: assignment.subjectId,
            studentId: assignment.studentId,
            academicYearId: assignment.academicYearId,
          },
        },
        tx,
      );

      return assignment;
    });

    await this.notifications.notify([updated.studentId, updated.supervisorId], {
      type: 'assignment.cancelled',
      message: "Une affectation PFE a été annulée par l'administration.",
      link: '/pfe-iris/affectations',
    });

    return toAssignmentResponse(updated);
  }
}
