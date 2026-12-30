import { HttpStatus, Injectable } from '@nestjs/common';
import { hasAnyRole, type AuthenticatedUser } from '@estin/identity-auth';
import { AuditService } from '../audit/audit.service.js';
import type { RequestCaller } from '../common/caller.decorator.js';
import { loadConfig } from '../common/config.js';
import { PfeIrisErrorCode, pfeIrisError } from '../common/errors.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { ReferenceDataClient } from '../reference/reference-data.client.js';
import {
  SUBJECT_DECIDABLE_STATUSES,
  SUBJECT_EDITABLE_STATUSES,
  SUBJECT_QUOTA_STATUSES,
  isUuid,
  toSubjectEventResponse,
  toSubjectResponse,
  type SubjectClosureInput,
  type SubjectDecisionInput,
  type SubjectHistoryResponse,
  type SubjectListQuery,
  type SubjectListResponse,
  type SubjectResponse,
  type SubjectStatus,
  type SubjectWriteInput,
} from './subjects.types.js';

const SUBJECT_INCLUDE = {
  _count: {
    select: {
      assignments: { where: { status: 'active' } },
    },
  },
} as const;

const NOT_FOUND_MESSAGE = 'Sujet introuvable.';

function isAdmin(user: AuthenticatedUser): boolean {
  return hasAnyRole(user, 'administration');
}

function isTeacher(user: AuthenticatedUser): boolean {
  return hasAnyRole(user, 'teacher', 'department-head');
}

function canReadSubject(
  user: AuthenticatedUser,
  subject: { supervisorId: string; status: string },
): boolean {
  if (isAdmin(user)) return true;
  if (subject.status === 'validated') return true;
  if (isTeacher(user) && subject.supervisorId === user.personId) return true;
  return false;
}

@Injectable()
export class SubjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly reference: ReferenceDataClient,
    private readonly notifications: NotificationsService,
  ) {}

  async list(caller: RequestCaller, query: SubjectListQuery): Promise<SubjectListResponse> {
    const emptyPage = (): SubjectListResponse => ({
      data: [],
      pagination: { page: query.page, pageSize: query.pageSize, total: 0, totalPages: 1 },
    });

    const andConditions: Prisma.SubjectWhereInput[] = [];

    if (isAdmin(caller.user)) {
      if (query.status) andConditions.push({ status: query.status });
    } else if (isTeacher(caller.user)) {
      if (query.status === 'validated') {
        andConditions.push({ status: 'validated' });
      } else if (query.status) {
        andConditions.push({ supervisorId: caller.user.personId, status: query.status });
      } else {
        andConditions.push({
          OR: [{ supervisorId: caller.user.personId }, { status: 'validated' }],
        });
      }
    } else {
      // Étudiant : uniquement les sujets validés, jamais de fuite d'un autre statut.
      if (query.status && query.status !== 'validated') {
        return emptyPage();
      }
      andConditions.push({ status: 'validated' });
    }

    if (query.academicYearId) {
      andConditions.push({ academicYearId: query.academicYearId });
    }
    if (query.supervisorId) {
      andConditions.push({ supervisorId: query.supervisorId });
    }
    if (query.domain) {
      andConditions.push({ domain: { equals: query.domain, mode: 'insensitive' } });
    }
    if (query.q) {
      const escaped = query.q.replace(/[%_\\]/g, '\\$&');
      const pattern = `%${escaped}%`;
      const techMatches = await this.prisma.$queryRaw<{ id: string }[]>`
        SELECT id FROM pfe_iris.subjects
        WHERE EXISTS (
          SELECT 1 FROM unnest(technologies) AS tech
          WHERE tech ILIKE ${pattern} ESCAPE '\\'
        )
      `;
      const searchOr: Prisma.SubjectWhereInput[] = [
        { title: { contains: query.q, mode: 'insensitive' } },
        { description: { contains: query.q, mode: 'insensitive' } },
        { domain: { contains: query.q, mode: 'insensitive' } },
        { supervisorId: { contains: query.q, mode: 'insensitive' } },
      ];
      if (techMatches.length > 0) {
        searchOr.push({ id: { in: techMatches.map((row) => row.id) } });
      }
      andConditions.push({ OR: searchOr });
    }

    const where: Prisma.SubjectWhereInput = andConditions.length > 0 ? { AND: andConditions } : {};
    const skip = (query.page - 1) * query.pageSize;

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.subject.count({ where }),
      this.prisma.subject.findMany({
        where,
        include: SUBJECT_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.pageSize,
      }),
    ]);

    return {
      data: rows.map(toSubjectResponse),
      pagination: {
        page: query.page,
        pageSize: query.pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
      },
    };
  }

  async getById(caller: RequestCaller, id: string): Promise<SubjectResponse> {
    if (!isUuid(id)) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        NOT_FOUND_MESSAGE,
      );
    }
    const subject = await this.prisma.subject.findUnique({
      where: { id },
      include: SUBJECT_INCLUDE,
    });
    if (!subject || !canReadSubject(caller.user, subject)) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        NOT_FOUND_MESSAGE,
      );
    }
    return toSubjectResponse(subject);
  }

  async create(caller: RequestCaller, input: SubjectWriteInput): Promise<SubjectResponse> {
    const academicYear = await this.reference.getCurrentAcademicYear(caller.token);

    const created = await this.prisma.$transaction(async (tx) => {
      const subject = await tx.subject.create({
        data: {
          title: input.title,
          description: input.description,
          problem: input.problem,
          objectives: input.objectives,
          expectedResults: input.expectedResults,
          technologies: input.technologies,
          domain: input.domain,
          prerequisites: input.prerequisites,
          constraints: input.constraints,
          capacity: input.capacity,
          status: 'draft',
          supervisorId: caller.user.personId,
          academicYearId: academicYear.id,
        },
        include: SUBJECT_INCLUDE,
      });

      await tx.subjectEvent.create({
        data: {
          subjectId: subject.id,
          fromStatus: null,
          toStatus: 'draft',
          actorId: caller.user.personId,
        },
      });

      await this.audit.record(
        {
          actorId: caller.user.personId,
          action: 'subject.created',
          entity: 'subject',
          entityId: subject.id,
          details: { academicYearId: academicYear.id, status: 'draft' },
        },
        tx,
      );

      return subject;
    });

    return toSubjectResponse(created);
  }

  async update(
    caller: RequestCaller,
    id: string,
    input: SubjectWriteInput,
  ): Promise<SubjectResponse> {
    if (!isUuid(id)) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        NOT_FOUND_MESSAGE,
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.subject.findUnique({ where: { id } });
      if (!existing || existing.supervisorId !== caller.user.personId) {
        throw pfeIrisError(
          HttpStatus.NOT_FOUND,
          PfeIrisErrorCode.RESOURCE_NOT_FOUND,
          NOT_FOUND_MESSAGE,
        );
      }

      if (!SUBJECT_EDITABLE_STATUSES.includes(existing.status as SubjectStatus)) {
        throw pfeIrisError(
          HttpStatus.CONFLICT,
          PfeIrisErrorCode.INVALID_TRANSITION,
          'Seuls les sujets au statut « brouillon » ou « à modifier » peuvent être modifiés.',
        );
      }

      const subject = await tx.subject.update({
        where: { id },
        data: {
          title: input.title,
          description: input.description,
          problem: input.problem,
          objectives: input.objectives,
          expectedResults: input.expectedResults,
          technologies: input.technologies,
          domain: input.domain,
          prerequisites: input.prerequisites,
          constraints: input.constraints,
          capacity: input.capacity,
        },
        include: SUBJECT_INCLUDE,
      });

      await this.audit.record(
        {
          actorId: caller.user.personId,
          action: 'subject.updated',
          entity: 'subject',
          entityId: subject.id,
          details: { status: subject.status },
        },
        tx,
      );

      return subject;
    });

    return toSubjectResponse(updated);
  }

  async submit(caller: RequestCaller, id: string): Promise<SubjectResponse> {
    if (!isUuid(id)) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        NOT_FOUND_MESSAGE,
      );
    }
    const maxSubjects = loadConfig().maxSubjectsPerTeacher;

    const submitted = await this.prisma.$transaction(async (tx) => {
      const initial = await tx.subject.findUnique({ where: { id } });
      if (!initial || initial.supervisorId !== caller.user.personId) {
        throw pfeIrisError(
          HttpStatus.NOT_FOUND,
          PfeIrisErrorCode.RESOURCE_NOT_FOUND,
          NOT_FOUND_MESSAGE,
        );
      }

      // Verrou transactionnel sur (encadrant, année) pour sérialiser le contrôle du quota
      // et éviter une double soumission concurrente du même sujet.
      const lockKey = `subject-quota:${initial.supervisorId}:${initial.academicYearId}`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`;

      const current = await tx.subject.findUnique({ where: { id } });
      if (!current || current.supervisorId !== caller.user.personId) {
        throw pfeIrisError(
          HttpStatus.NOT_FOUND,
          PfeIrisErrorCode.RESOURCE_NOT_FOUND,
          NOT_FOUND_MESSAGE,
        );
      }

      if (!SUBJECT_EDITABLE_STATUSES.includes(current.status as SubjectStatus)) {
        throw pfeIrisError(
          HttpStatus.CONFLICT,
          PfeIrisErrorCode.INVALID_TRANSITION,
          'Seuls les sujets au statut « brouillon » ou « à modifier » peuvent être soumis.',
        );
      }

      // Un sujet « à modifier » est déjà comptabilisé dans le quota : ne pas le compter deux fois.
      if (!SUBJECT_QUOTA_STATUSES.includes(current.status as SubjectStatus)) {
        const activeCount = await tx.subject.count({
          where: {
            supervisorId: current.supervisorId,
            academicYearId: current.academicYearId,
            status: { in: [...SUBJECT_QUOTA_STATUSES] },
          },
        });
        if (activeCount >= maxSubjects) {
          throw pfeIrisError(
            HttpStatus.CONFLICT,
            PfeIrisErrorCode.QUOTA_EXCEEDED,
            `Vous avez atteint le nombre maximal de sujets (${maxSubjects}) pour cette année universitaire.`,
          );
        }
      }

      const subject = await tx.subject.update({
        where: { id },
        data: { status: 'submitted' },
        include: SUBJECT_INCLUDE,
      });

      await tx.subjectEvent.create({
        data: {
          subjectId: subject.id,
          fromStatus: current.status,
          toStatus: 'submitted',
          actorId: caller.user.personId,
        },
      });

      await this.audit.record(
        {
          actorId: caller.user.personId,
          action: 'subject.submitted',
          entity: 'subject',
          entityId: subject.id,
          details: { fromStatus: current.status, toStatus: 'submitted' },
        },
        tx,
      );

      return subject;
    });

    return toSubjectResponse(submitted);
  }

  private async transitionAsAdmin(
    caller: RequestCaller,
    id: string,
    options: {
      allowedFrom: readonly SubjectStatus[];
      toStatus: SubjectStatus;
      comment: string | null;
      action: string;
      conflictMessage: string;
    },
  ): Promise<SubjectResponse> {
    if (!isUuid(id)) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        NOT_FOUND_MESSAGE,
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.subject.findUnique({ where: { id } });
      if (!existing) {
        throw pfeIrisError(
          HttpStatus.NOT_FOUND,
          PfeIrisErrorCode.RESOURCE_NOT_FOUND,
          NOT_FOUND_MESSAGE,
        );
      }

      // Mise à jour conditionnelle atomique : empêche deux transitions concurrentes incompatibles.
      const result = await tx.subject.updateMany({
        where: { id, status: { in: [...options.allowedFrom] } },
        data: { status: options.toStatus },
      });
      if (result.count === 0) {
        throw pfeIrisError(
          HttpStatus.CONFLICT,
          PfeIrisErrorCode.INVALID_TRANSITION,
          options.conflictMessage,
        );
      }

      const subject = await tx.subject.findUniqueOrThrow({
        where: { id },
        include: SUBJECT_INCLUDE,
      });

      await tx.subjectEvent.create({
        data: {
          subjectId: subject.id,
          fromStatus: existing.status,
          toStatus: options.toStatus,
          actorId: caller.user.personId,
          comment: options.comment,
        },
      });

      await this.audit.record(
        {
          actorId: caller.user.personId,
          action: options.action,
          entity: 'subject',
          entityId: subject.id,
          details: {
            fromStatus: existing.status,
            toStatus: options.toStatus,
            ...(options.comment ? { comment: options.comment } : {}),
          },
        },
        tx,
      );

      return subject;
    });

    return toSubjectResponse(updated);
  }

  async review(caller: RequestCaller, id: string): Promise<SubjectResponse> {
    return this.transitionAsAdmin(caller, id, {
      allowedFrom: ['submitted'],
      toStatus: 'in_review',
      comment: null,
      action: 'subject.reviewed',
      conflictMessage: "Seul un sujet au statut « soumis » peut être passé en cours d'examen.",
    });
  }

  async decide(
    caller: RequestCaller,
    id: string,
    input: SubjectDecisionInput,
  ): Promise<SubjectResponse> {
    const decided = await this.transitionAsAdmin(caller, id, {
      allowedFrom: SUBJECT_DECIDABLE_STATUSES,
      toStatus: input.decision,
      comment: input.comment,
      action: 'subject.decided',
      conflictMessage:
        "Une décision n'est autorisée que sur un sujet au statut « soumis » ou « en cours d'examen ».",
    });
    const labels: Record<SubjectDecisionInput['decision'], string> = {
      validated: 'validé',
      to_revise: 'renvoyé pour modifications',
      rejected: 'refusé',
    };
    await this.notifications.notify(decided.supervisorId, {
      type: 'subject.decided',
      message: `Votre sujet « ${decided.title} » a été ${labels[input.decision]}.`,
      link: `/pfe-iris/sujets/${decided.id}`,
    });
    return decided;
  }

  async close(
    caller: RequestCaller,
    id: string,
    input: SubjectClosureInput,
  ): Promise<SubjectResponse> {
    return this.transitionAsAdmin(caller, id, {
      allowedFrom: ['validated'],
      toStatus: 'closed',
      comment: input.comment,
      action: 'subject.closed',
      conflictMessage: 'Seul un sujet au statut « validé » peut être clôturé.',
    });
  }

  async getHistory(caller: RequestCaller, id: string): Promise<SubjectHistoryResponse> {
    if (!isUuid(id)) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        NOT_FOUND_MESSAGE,
      );
    }

    const subject = await this.prisma.subject.findUnique({
      where: { id },
      select: { id: true, supervisorId: true },
    });
    if (!subject) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        NOT_FOUND_MESSAGE,
      );
    }
    if (!isAdmin(caller.user) && subject.supervisorId !== caller.user.personId) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        NOT_FOUND_MESSAGE,
      );
    }

    const events = await this.prisma.subjectEvent.findMany({
      where: { subjectId: id },
      orderBy: { createdAt: 'asc' },
    });

    return { data: events.map(toSubjectEventResponse) };
  }
}
