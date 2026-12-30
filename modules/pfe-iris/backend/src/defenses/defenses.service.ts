import type { ReadStream } from 'node:fs';
import { HttpStatus, Injectable } from '@nestjs/common';
import { hasAnyRole } from '@estin/identity-auth';
import { AuditService } from '../audit/audit.service.js';
import type { RequestCaller } from '../common/caller.decorator.js';
import { loadConfig } from '../common/config.js';
import { PfeIrisErrorCode, pfeIrisError } from '../common/errors.js';
import { PrismaService, type Tx } from '../database/prisma.service.js';
import {
  DOCUMENT_TYPES,
  type DocumentType,
  type UploadedMultipartFile,
} from '../dossiers/dossiers.types.js';
import type { Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { ReferenceDataClient } from '../reference/reference-data.client.js';
import { StorageService } from '../storage/storage.service.js';
import { isUuid } from '../subjects/subjects.types.js';
import {
  toDefenseReportVersionResponse,
  toDefenseResponse,
  type DefenseCancelInput,
  type DefenseCheckResponse,
  type DefenseConflict,
  type DefenseListQuery,
  type DefenseListResponse,
  type DefenseReportListResponse,
  type DefenseReportVersionResponse,
  type DefenseResponse,
  type DefenseWriteInput,
} from './defenses.types.js';

const NOT_FOUND_DEFENSE = 'Soutenance introuvable.';
const NOT_FOUND_ASSIGNMENT = 'Affectation introuvable.';

const DEFENSE_INCLUDE = {
  jury: { select: { teacherId: true, isPresident: true } },
  assignment: { select: { studentId: true, supervisorId: true, subjectId: true } },
} as const;

type DefenseWithRelations = Prisma.DefenseGetPayload<{ include: typeof DEFENSE_INCLUDE }>;

function canReadDefense(caller: RequestCaller, defense: DefenseWithRelations): boolean {
  if (hasAnyRole(caller.user, 'administration')) return true;
  if (defense.assignment.studentId === caller.user.personId) return true;
  if (defense.assignment.supervisorId === caller.user.personId) return true;
  return defense.jury.some((member) => member.teacherId === caller.user.personId);
}

function canAccessReport(
  caller: RequestCaller,
  jury: Array<{ teacherId: string; isPresident: boolean }>,
): boolean {
  if (hasAnyRole(caller.user, 'administration')) return true;
  return jury.some((member) => member.teacherId === caller.user.personId && member.isPresident);
}

@Injectable()
export class DefensesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly reference: ReferenceDataClient,
    private readonly storage: StorageService,
    private readonly notifications: NotificationsService,
  ) {}

  private async evaluateChecks(
    tx: Tx | PrismaService,
    input: DefenseWriteInput,
    excludeDefenseId?: string,
  ): Promise<DefenseCheckResponse> {
    const assignment = await tx.assignment.findUnique({
      where: { id: input.assignmentId },
      include: {
        documents: {
          include: {
            versions: { select: { id: true }, take: 1 },
          },
        },
      },
    });
    if (!assignment) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        NOT_FOUND_ASSIGNMENT,
      );
    }

    const presentTypes = new Set<string>(
      assignment.documents.filter((doc) => doc.versions.length > 0).map((doc) => doc.type),
    );
    const missingDocuments: DocumentType[] = DOCUMENT_TYPES.filter(
      (type) => !presentTypes.has(type),
    );

    const conflicts: DefenseConflict[] = [];
    const supervisorBlocking = loadConfig().supervisorBlocking;
    const juryIds = input.jury.map((m) => m.teacherId);

    // 1. Éligibilité jury (non éligible par défaut tant que non activé par l'administration).
    const eligibilities = await tx.teacherEligibility.findMany({
      where: { teacherId: { in: juryIds } },
    });
    const eligibleMap = new Map(eligibilities.map((row) => [row.teacherId, row.eligible]));
    for (const teacherId of juryIds) {
      if (eligibleMap.get(teacherId) !== true) {
        conflicts.push({
          kind: 'eligibility',
          targetId: teacherId,
          message: `L'enseignant ${teacherId} n'est pas éligible pour siéger dans un jury.`,
        });
      }
    }

    // 2. Indisponibilités déclarées (jury + encadrant si bloquant).
    const teacherIdsToCheck = supervisorBlocking
      ? Array.from(new Set([...juryIds, assignment.supervisorId]))
      : juryIds;
    const unavailabilities = await tx.teacherUnavailability.findMany({
      where: {
        teacherId: { in: teacherIdsToCheck },
        startsAt: { lt: input.endsAt },
        endsAt: { gt: input.startsAt },
      },
    });
    for (const unav of unavailabilities) {
      conflicts.push({
        kind: 'unavailability',
        targetId: unav.teacherId,
        message: `L'enseignant ${unav.teacherId} est indisponible sur ce créneau.`,
      });
    }

    // 3. Chevauchements avec d'autres soutenances non annulées.
    const overlapping = await tx.defense.findMany({
      where: {
        status: { not: 'cancelled' },
        startsAt: { lt: input.endsAt },
        endsAt: { gt: input.startsAt },
        ...(excludeDefenseId ? { id: { not: excludeDefenseId } } : {}),
      },
      include: {
        jury: { select: { teacherId: true } },
        assignment: { select: { studentId: true, supervisorId: true } },
      },
    });

    for (const other of overlapping) {
      if (other.roomId === input.roomId) {
        conflicts.push({
          kind: 'room',
          targetId: input.roomId,
          message: `La salle ${input.roomId} est déjà réservée sur ce créneau.`,
        });
      }
      if (other.assignment.studentId === assignment.studentId) {
        conflicts.push({
          kind: 'student',
          targetId: assignment.studentId,
          message: `L'étudiant ${assignment.studentId} a déjà une soutenance sur ce créneau.`,
        });
      }
      for (const teacherId of juryIds) {
        const busyInJury = other.jury.some((m) => m.teacherId === teacherId);
        const busyAsSupervisor = other.assignment.supervisorId === teacherId;
        if (busyInJury || busyAsSupervisor) {
          conflicts.push({
            kind: 'jury',
            targetId: teacherId,
            message: `Le membre du jury ${teacherId} a déjà une soutenance sur ce créneau.`,
          });
        }
      }
      if (supervisorBlocking && !juryIds.includes(assignment.supervisorId)) {
        const supBusyInJury = other.jury.some((m) => m.teacherId === assignment.supervisorId);
        const supBusyAsSupervisor = other.assignment.supervisorId === assignment.supervisorId;
        if (supBusyInJury || supBusyAsSupervisor) {
          conflicts.push({
            kind: 'supervisor',
            targetId: assignment.supervisorId,
            message: `L'encadrant ${assignment.supervisorId} a déjà une soutenance sur ce créneau.`,
          });
        }
      }
    }

    return {
      ok: missingDocuments.length === 0 && conflicts.length === 0,
      missingDocuments,
      conflicts,
    };
  }

  private async ensureRoomExists(token: string, roomId: string): Promise<void> {
    const room = await this.reference.getRoom(token, roomId);
    if (!room) {
      throw pfeIrisError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        PfeIrisErrorCode.VALIDATION_FAILED,
        'La requête contient des champs invalides.',
        {
          fields: [
            {
              path: 'roomId',
              rule: 'NOT_FOUND',
              message: 'Salle introuvable dans le référentiel P2.',
            },
          ],
        },
      );
    }
  }

  private throwForCheckFailures(check: DefenseCheckResponse): never {
    if (check.missingDocuments.length > 0) {
      throw pfeIrisError(
        HttpStatus.CONFLICT,
        PfeIrisErrorCode.INCOMPLETE_DOSSIER,
        'Le dossier est incomplet : les trois documents obligatoires doivent être déposés avant programmation.',
        { missingDocuments: check.missingDocuments },
      );
    }
    const onlyEligibility = check.conflicts.every((c) => c.kind === 'eligibility');
    throw pfeIrisError(
      HttpStatus.CONFLICT,
      onlyEligibility ? PfeIrisErrorCode.NOT_ELIGIBLE : PfeIrisErrorCode.SCHEDULE_CONFLICT,
      onlyEligibility
        ? 'Un ou plusieurs membres du jury ne sont pas éligibles.'
        : 'Conflit horaire ou d’indisponibilité détecté.',
      { conflicts: check.conflicts },
    );
  }

  async check(input: DefenseWriteInput): Promise<DefenseCheckResponse> {
    return this.evaluateChecks(this.prisma, input);
  }

  async list(caller: RequestCaller, query: DefenseListQuery): Promise<DefenseListResponse> {
    const andConditions: Prisma.DefenseWhereInput[] = [];
    const admin = hasAnyRole(caller.user, 'administration');
    const teacher = hasAnyRole(caller.user, 'teacher', 'department-head');

    if (admin) {
      // L'administration consulte toutes les soutenances.
    } else if (teacher) {
      andConditions.push({
        OR: [
          { assignment: { supervisorId: caller.user.personId } },
          { jury: { some: { teacherId: caller.user.personId } } },
        ],
      });
    } else {
      andConditions.push({ assignment: { studentId: caller.user.personId } });
    }

    if (query.status) andConditions.push({ status: query.status });

    const where: Prisma.DefenseWhereInput = andConditions.length > 0 ? { AND: andConditions } : {};
    const skip = (query.page - 1) * query.pageSize;

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.defense.count({ where }),
      this.prisma.defense.findMany({
        where,
        include: DEFENSE_INCLUDE,
        orderBy: { startsAt: 'asc' },
        skip,
        take: query.pageSize,
      }),
    ]);

    return {
      data: rows.map(toDefenseResponse),
      pagination: {
        page: query.page,
        pageSize: query.pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
      },
    };
  }

  async getById(caller: RequestCaller, id: string): Promise<DefenseResponse> {
    if (!isUuid(id)) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        NOT_FOUND_DEFENSE,
      );
    }

    const defense = await this.prisma.defense.findUnique({
      where: { id },
      include: DEFENSE_INCLUDE,
    });
    if (!defense || !canReadDefense(caller, defense)) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        NOT_FOUND_DEFENSE,
      );
    }
    return toDefenseResponse(defense);
  }

  async schedule(caller: RequestCaller, input: DefenseWriteInput): Promise<DefenseResponse> {
    await this.ensureRoomExists(caller.token, input.roomId);

    const created = await this.prisma.$transaction(async (tx) => {
      const assignment = await tx.assignment.findUnique({
        where: { id: input.assignmentId },
        select: { id: true, studentId: true, supervisorId: true, status: true },
      });
      if (!assignment) {
        throw pfeIrisError(
          HttpStatus.NOT_FOUND,
          PfeIrisErrorCode.RESOURCE_NOT_FOUND,
          NOT_FOUND_ASSIGNMENT,
        );
      }
      if (assignment.status !== 'active') {
        throw pfeIrisError(
          HttpStatus.CONFLICT,
          PfeIrisErrorCode.INVALID_TRANSITION,
          'Impossible de programmer une soutenance sur une affectation annulée.',
        );
      }

      const lockKeys = Array.from(
        new Set([
          `defense-assignment:${assignment.id}`,
          `defense-room:${input.roomId}`,
          `defense-student:${assignment.studentId}`,
          `defense-teacher:${assignment.supervisorId}`,
          ...input.jury.map((m) => `defense-teacher:${m.teacherId}`),
        ]),
      ).sort();
      for (const lockKey of lockKeys) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`;
      }

      const existingDefense = await tx.defense.findFirst({
        where: { assignmentId: assignment.id, status: { not: 'cancelled' } },
        select: { id: true },
      });
      if (existingDefense) {
        throw pfeIrisError(
          HttpStatus.CONFLICT,
          PfeIrisErrorCode.INVALID_TRANSITION,
          'Une soutenance non annulée existe déjà pour cette affectation.',
        );
      }

      const check = await this.evaluateChecks(tx, input);
      if (!check.ok) this.throwForCheckFailures(check);

      const defense = await tx.defense.create({
        data: {
          assignmentId: assignment.id,
          roomId: input.roomId,
          startsAt: input.startsAt,
          endsAt: input.endsAt,
          status: 'scheduled',
          jury: {
            create: input.jury.map((m) => ({ teacherId: m.teacherId, isPresident: m.isPresident })),
          },
        },
        include: DEFENSE_INCLUDE,
      });

      await this.audit.record(
        {
          actorId: caller.user.personId,
          action: 'defense.scheduled',
          entity: 'defense',
          entityId: defense.id,
          details: {
            assignmentId: defense.assignmentId,
            roomId: defense.roomId,
            startsAt: defense.startsAt.toISOString(),
            endsAt: defense.endsAt.toISOString(),
          },
        },
        tx,
      );

      return defense;
    });

    await this.notifications.notify(
      [
        created.assignment.studentId,
        created.assignment.supervisorId,
        ...created.jury.map((m) => m.teacherId),
      ],
      {
        type: 'defense.scheduled',
        message: 'Une soutenance PFE a été programmée.',
        link: `/pfe-iris/soutenances/${created.id}`,
      },
    );

    return toDefenseResponse(created);
  }

  async update(
    caller: RequestCaller,
    id: string,
    input: DefenseWriteInput,
  ): Promise<DefenseResponse> {
    if (!isUuid(id)) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        NOT_FOUND_DEFENSE,
      );
    }
    await this.ensureRoomExists(caller.token, input.roomId);

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.defense.findUnique({
        where: { id },
        include: DEFENSE_INCLUDE,
      });
      if (!existing) {
        throw pfeIrisError(
          HttpStatus.NOT_FOUND,
          PfeIrisErrorCode.RESOURCE_NOT_FOUND,
          NOT_FOUND_DEFENSE,
        );
      }
      if (existing.status !== 'scheduled') {
        throw pfeIrisError(
          HttpStatus.CONFLICT,
          PfeIrisErrorCode.INVALID_TRANSITION,
          'Seule une soutenance programmée peut être modifiée.',
        );
      }
      if (input.assignmentId !== existing.assignmentId) {
        throw pfeIrisError(
          HttpStatus.CONFLICT,
          PfeIrisErrorCode.INVALID_TRANSITION,
          "L'affectation associée à une soutenance ne peut pas être modifiée.",
        );
      }

      const lockKeys = Array.from(
        new Set([
          `defense-assignment:${existing.assignmentId}`,
          `defense-room:${existing.roomId}`,
          `defense-room:${input.roomId}`,
          `defense-student:${existing.assignment.studentId}`,
          `defense-teacher:${existing.assignment.supervisorId}`,
          ...input.jury.map((m) => `defense-teacher:${m.teacherId}`),
        ]),
      ).sort();
      for (const lockKey of lockKeys) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`;
      }

      const check = await this.evaluateChecks(tx, input, id);
      if (!check.ok) this.throwForCheckFailures(check);

      await tx.juryMember.deleteMany({ where: { defenseId: id } });
      const defense = await tx.defense.update({
        where: { id },
        data: {
          roomId: input.roomId,
          startsAt: input.startsAt,
          endsAt: input.endsAt,
          jury: {
            create: input.jury.map((m) => ({ teacherId: m.teacherId, isPresident: m.isPresident })),
          },
        },
        include: DEFENSE_INCLUDE,
      });

      await this.audit.record(
        {
          actorId: caller.user.personId,
          action: 'defense.updated',
          entity: 'defense',
          entityId: defense.id,
          details: {
            roomId: defense.roomId,
            startsAt: defense.startsAt.toISOString(),
            endsAt: defense.endsAt.toISOString(),
          },
        },
        tx,
      );

      return defense;
    });

    return toDefenseResponse(updated);
  }

  async markHeld(caller: RequestCaller, id: string): Promise<DefenseResponse> {
    if (!isUuid(id)) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        NOT_FOUND_DEFENSE,
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.defense.findUnique({ where: { id } });
      if (!existing) {
        throw pfeIrisError(
          HttpStatus.NOT_FOUND,
          PfeIrisErrorCode.RESOURCE_NOT_FOUND,
          NOT_FOUND_DEFENSE,
        );
      }

      const result = await tx.defense.updateMany({
        where: { id, status: 'scheduled' },
        data: { status: 'held' },
      });
      if (result.count === 0) {
        throw pfeIrisError(
          HttpStatus.CONFLICT,
          PfeIrisErrorCode.INVALID_TRANSITION,
          'Seule une soutenance programmée peut être marquée comme tenue.',
        );
      }

      const defense = await tx.defense.findUniqueOrThrow({
        where: { id },
        include: DEFENSE_INCLUDE,
      });
      await this.audit.record(
        {
          actorId: caller.user.personId,
          action: 'defense.held',
          entity: 'defense',
          entityId: defense.id,
        },
        tx,
      );
      return defense;
    });

    return toDefenseResponse(updated);
  }

  async cancel(
    caller: RequestCaller,
    id: string,
    input: DefenseCancelInput,
  ): Promise<DefenseResponse> {
    if (!isUuid(id)) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        NOT_FOUND_DEFENSE,
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.defense.findUnique({ where: { id } });
      if (!existing) {
        throw pfeIrisError(
          HttpStatus.NOT_FOUND,
          PfeIrisErrorCode.RESOURCE_NOT_FOUND,
          NOT_FOUND_DEFENSE,
        );
      }

      const result = await tx.defense.updateMany({
        where: { id, status: 'scheduled' },
        data: { status: 'cancelled', cancelledReason: input.reason },
      });
      if (result.count === 0) {
        throw pfeIrisError(
          HttpStatus.CONFLICT,
          PfeIrisErrorCode.INVALID_TRANSITION,
          'Seule une soutenance programmée peut être annulée.',
        );
      }

      const defense = await tx.defense.findUniqueOrThrow({
        where: { id },
        include: DEFENSE_INCLUDE,
      });
      await this.audit.record(
        {
          actorId: caller.user.personId,
          action: 'defense.cancelled',
          entity: 'defense',
          entityId: defense.id,
          details: { reason: input.reason },
        },
        tx,
      );
      return defense;
    });

    await this.notifications.notify(
      [
        updated.assignment.studentId,
        updated.assignment.supervisorId,
        ...updated.jury.map((m) => m.teacherId),
      ],
      {
        type: 'defense.cancelled',
        message: 'Une soutenance PFE a été annulée.',
        link: `/pfe-iris/soutenances/${updated.id}`,
      },
    );

    return toDefenseResponse(updated);
  }

  async archive(caller: RequestCaller, id: string): Promise<DefenseResponse> {
    if (!isUuid(id)) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        NOT_FOUND_DEFENSE,
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.defense.findUnique({ where: { id } });
      if (!existing) {
        throw pfeIrisError(
          HttpStatus.NOT_FOUND,
          PfeIrisErrorCode.RESOURCE_NOT_FOUND,
          NOT_FOUND_DEFENSE,
        );
      }
      if (existing.archivedAt !== null) {
        throw pfeIrisError(
          HttpStatus.CONFLICT,
          PfeIrisErrorCode.INVALID_TRANSITION,
          'Cette soutenance est déjà archivée.',
        );
      }

      const result = await tx.defense.updateMany({
        where: { id, status: 'report_submitted', archivedAt: null },
        data: { archivedAt: new Date() },
      });
      if (result.count === 0) {
        throw pfeIrisError(
          HttpStatus.CONFLICT,
          PfeIrisErrorCode.INVALID_TRANSITION,
          'La soutenance ne peut être archivée qu’après le dépôt du rapport.',
        );
      }

      const defense = await tx.defense.findUniqueOrThrow({
        where: { id },
        include: DEFENSE_INCLUDE,
      });
      await this.audit.record(
        {
          actorId: caller.user.personId,
          action: 'defense.archived',
          entity: 'defense',
          entityId: defense.id,
        },
        tx,
      );
      return defense;
    });

    return toDefenseResponse(updated);
  }

  async listReports(caller: RequestCaller, defenseId: string): Promise<DefenseReportListResponse> {
    if (!isUuid(defenseId)) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        NOT_FOUND_DEFENSE,
      );
    }

    const defense = await this.prisma.defense.findUnique({
      where: { id: defenseId },
      include: { jury: { select: { teacherId: true, isPresident: true } } },
    });
    if (!defense || !canAccessReport(caller, defense.jury)) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        NOT_FOUND_DEFENSE,
      );
    }

    const reports = await this.prisma.defenseReportVersion.findMany({
      where: { defenseId },
      orderBy: [{ createdAt: 'asc' }, { version: 'asc' }],
    });
    return { data: reports.map(toDefenseReportVersionResponse) };
  }

  async uploadReport(
    caller: RequestCaller,
    defenseId: string,
    file: UploadedMultipartFile | undefined,
  ): Promise<DefenseReportVersionResponse> {
    if (!isUuid(defenseId)) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        NOT_FOUND_DEFENSE,
      );
    }

    if (!file || !file.buffer) {
      throw pfeIrisError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        PfeIrisErrorCode.VALIDATION_FAILED,
        'La requête contient des champs invalides.',
        {
          fields: [{ path: 'file', rule: 'REQUIRED', message: 'Le fichier PDF est obligatoire.' }],
        },
      );
    }

    const defense = await this.prisma.defense.findUnique({
      where: { id: defenseId },
      include: { jury: { select: { teacherId: true, isPresident: true } } },
    });
    if (!defense || !canAccessReport(caller, defense.jury)) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        NOT_FOUND_DEFENSE,
      );
    }

    if (defense.status !== 'scheduled' && defense.status !== 'held') {
      throw pfeIrisError(
        HttpStatus.CONFLICT,
        PfeIrisErrorCode.INVALID_TRANSITION,
        'Le rapport ne peut être déposé que pour une soutenance programmée ou tenue.',
      );
    }

    if (defense.startsAt.getTime() > Date.now()) {
      throw pfeIrisError(
        HttpStatus.CONFLICT,
        PfeIrisErrorCode.INVALID_TRANSITION,
        "Le rapport ne peut être déposé qu'après l'heure de début de la soutenance.",
      );
    }

    const stored = await this.storage.savePdf(file.buffer, file.originalname);

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const lockKey = `defense-report:${defenseId}`;
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`;

        const current = await tx.defense.findUnique({
          where: { id: defenseId },
          select: { status: true, startsAt: true },
        });
        if (!current || (current.status !== 'scheduled' && current.status !== 'held')) {
          throw pfeIrisError(
            HttpStatus.CONFLICT,
            PfeIrisErrorCode.INVALID_TRANSITION,
            'Le rapport ne peut être déposé que pour une soutenance programmée ou tenue.',
          );
        }

        const latest = await tx.defenseReportVersion.findFirst({
          where: { defenseId },
          orderBy: { version: 'desc' },
          select: { version: true },
        });
        const nextVersion = (latest?.version ?? 0) + 1;

        const report = await tx.defenseReportVersion.create({
          data: {
            defenseId,
            version: nextVersion,
            fileName: stored.fileName,
            storageKey: stored.storageKey,
            sizeBytes: stored.sizeBytes,
            sha256: stored.sha256,
            uploadedBy: caller.user.personId,
          },
        });

        await tx.defense.update({
          where: { id: defenseId },
          data: { status: 'report_submitted' },
        });

        await this.audit.record(
          {
            actorId: caller.user.personId,
            action: 'defense_report.uploaded',
            entity: 'defense_report_version',
            entityId: report.id,
            details: {
              defenseId,
              version: report.version,
              fileName: report.fileName,
              sizeBytes: report.sizeBytes,
              sha256: report.sha256,
            },
          },
          tx,
        );

        return report;
      });

      return toDefenseReportVersionResponse(created);
    } catch (error) {
      await this.storage.deletePdf(stored.storageKey);
      throw error;
    }
  }

  async openReportContent(
    caller: RequestCaller,
    versionId: string,
  ): Promise<{ stream: ReadStream; fileName: string }> {
    if (!isUuid(versionId)) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        'Rapport introuvable.',
      );
    }

    const report = await this.prisma.defenseReportVersion.findUnique({
      where: { id: versionId },
      include: {
        defense: {
          include: { jury: { select: { teacherId: true, isPresident: true } } },
        },
      },
    });
    if (!report || !canAccessReport(caller, report.defense.jury)) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        'Rapport introuvable.',
      );
    }

    const stream = await this.storage.openPdfStream(report.storageKey);
    return { stream, fileName: report.fileName };
  }
}
