import type { ReadStream } from 'node:fs';
import { HttpStatus, Injectable } from '@nestjs/common';
import { hasAnyRole } from '@estin/identity-auth';
import { ApiException } from '@estin/shell-nest';
import { AuditService } from '../audit/audit.service.js';
import type { RequestCaller } from '../common/caller.decorator.js';
import { PfeIrisErrorCode, pfeIrisError } from '../common/errors.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { StorageService } from '../storage/storage.service.js';
import { isUuid } from '../subjects/subjects.types.js';
import {
  DOCUMENT_TYPES,
  toDocumentVersionResponse,
  type DocumentType,
  type DocumentVersionResponse,
  type DossierDocumentSlot,
  type DossierHistoryResponse,
  type DossierListQuery,
  type DossierListResponse,
  type DossierResponse,
  type UploadedMultipartFile,
} from './dossiers.types.js';

const NOT_FOUND_DOSSIER = 'Dossier introuvable.';
const NOT_FOUND_DOCUMENT = 'Document introuvable.';

const DOSSIER_INCLUDE = {
  documents: {
    include: {
      versions: {
        orderBy: { version: 'desc' as const },
        take: 1,
      },
    },
  },
  defenses: {
    where: { status: { not: 'cancelled' } },
    select: {
      id: true,
      jury: { select: { teacherId: true } },
    },
    take: 1,
  },
} as const;

type AssignmentWithDossier = Prisma.AssignmentGetPayload<{ include: typeof DOSSIER_INCLUDE }>;

function canReadDossier(caller: RequestCaller, assignment: AssignmentWithDossier): boolean {
  if (hasAnyRole(caller.user, 'administration')) return true;
  if (assignment.studentId === caller.user.personId) return true;
  if (assignment.supervisorId === caller.user.personId) return true;
  const juryTeachers = assignment.defenses.flatMap((d) => d.jury.map((m) => m.teacherId));
  return juryTeachers.includes(caller.user.personId);
}

function toDossierResponse(assignment: AssignmentWithDossier): DossierResponse {
  const byType = new Map<string, (typeof assignment.documents)[number]>();
  for (const doc of assignment.documents) {
    byType.set(doc.type, doc);
  }

  const documents: DossierDocumentSlot[] = DOCUMENT_TYPES.map((type) => {
    const doc = byType.get(type);
    const latest = doc?.versions[0];
    return {
      type,
      present: Boolean(latest),
      latestVersion: latest ? toDocumentVersionResponse(type, latest) : null,
    };
  });

  return {
    assignmentId: assignment.id,
    studentId: assignment.studentId,
    subjectId: assignment.subjectId,
    supervisorId: assignment.supervisorId,
    complete: documents.every((slot) => slot.present),
    documents,
    defenseId: assignment.defenses[0]?.id ?? null,
  };
}

@Injectable()
export class DossiersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  async list(caller: RequestCaller, query: DossierListQuery): Promise<DossierListResponse> {
    const andConditions: Prisma.AssignmentWhereInput[] = [{ status: 'active' }];
    const admin = hasAnyRole(caller.user, 'administration');
    const teacher = hasAnyRole(caller.user, 'teacher', 'department-head');

    if (admin) {
      // L'administration consulte tous les dossiers actifs.
    } else if (teacher) {
      andConditions.push({
        OR: [
          { supervisorId: caller.user.personId },
          {
            defenses: {
              some: {
                status: { not: 'cancelled' },
                jury: { some: { teacherId: caller.user.personId } },
              },
            },
          },
        ],
      });
    } else {
      andConditions.push({ studentId: caller.user.personId });
    }

    if (query.academicYearId) {
      andConditions.push({ academicYearId: query.academicYearId });
    }

    if (query.complete !== undefined) {
      const hasAllThree: Prisma.AssignmentWhereInput = {
        AND: DOCUMENT_TYPES.map((type) => ({
          documents: { some: { type, versions: { some: {} } } },
        })),
      };
      andConditions.push(query.complete ? hasAllThree : { NOT: hasAllThree });
    }

    const where: Prisma.AssignmentWhereInput = { AND: andConditions };
    const skip = (query.page - 1) * query.pageSize;

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.assignment.count({ where }),
      this.prisma.assignment.findMany({
        where,
        include: DOSSIER_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.pageSize,
      }),
    ]);

    return {
      data: rows.map(toDossierResponse),
      pagination: {
        page: query.page,
        pageSize: query.pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
      },
    };
  }

  async getById(caller: RequestCaller, assignmentId: string): Promise<DossierResponse> {
    if (!isUuid(assignmentId)) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        NOT_FOUND_DOSSIER,
      );
    }

    const assignment = await this.prisma.assignment.findUnique({
      where: { id: assignmentId },
      include: DOSSIER_INCLUDE,
    });
    if (!assignment || !canReadDossier(caller, assignment)) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        NOT_FOUND_DOSSIER,
      );
    }

    return toDossierResponse(assignment);
  }

  async uploadDocument(
    caller: RequestCaller,
    assignmentId: string,
    type: DocumentType,
    file: UploadedMultipartFile | undefined,
  ): Promise<DocumentVersionResponse> {
    if (!isUuid(assignmentId)) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        NOT_FOUND_DOSSIER,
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

    const existing = await this.prisma.assignment.findUnique({
      where: { id: assignmentId },
      select: {
        id: true,
        studentId: true,
        supervisorId: true,
        status: true,
        defenses: {
          where: { status: { not: 'cancelled' } },
          select: { id: true, status: true },
          take: 1,
        },
      },
    });

    if (!existing) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        NOT_FOUND_DOSSIER,
      );
    }

    const isStudentOwner = existing.studentId === caller.user.personId;
    const isSupervisorOwner = existing.supervisorId === caller.user.personId;

    if (!isStudentOwner && !isSupervisorOwner) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        NOT_FOUND_DOSSIER,
      );
    }

    if (type === 'authorization' && !isSupervisorOwner) {
      throw new ApiException(
        HttpStatus.FORBIDDEN,
        'AUTH_FORBIDDEN',
        "Seul l'encadrant peut déposer l'autorisation de soutenance.",
      );
    }
    if (type !== 'authorization' && !isStudentOwner) {
      throw new ApiException(
        HttpStatus.FORBIDDEN,
        'AUTH_FORBIDDEN',
        "Seul l'étudiant peut déposer le mémoire final et le rapport de plagiat.",
      );
    }

    if (existing.status !== 'active') {
      throw pfeIrisError(
        HttpStatus.CONFLICT,
        PfeIrisErrorCode.INVALID_TRANSITION,
        'Impossible de déposer un document sur une affectation annulée.',
      );
    }

    if (existing.defenses.length > 0) {
      throw pfeIrisError(
        HttpStatus.CONFLICT,
        PfeIrisErrorCode.INVALID_TRANSITION,
        "Le remplacement des documents est verrouillé tant qu'une soutenance est programmée ou tenue.",
      );
    }

    const stored = await this.storage.savePdf(file.buffer, file.originalname);

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const lockKey = `dossier-doc:${assignmentId}:${type}`;
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`;

        const current = await tx.assignment.findUnique({
          where: { id: assignmentId },
          select: {
            status: true,
            defenses: { where: { status: { not: 'cancelled' } }, select: { id: true }, take: 1 },
          },
        });
        if (!current || current.status !== 'active') {
          throw pfeIrisError(
            HttpStatus.CONFLICT,
            PfeIrisErrorCode.INVALID_TRANSITION,
            'Impossible de déposer un document sur une affectation annulée.',
          );
        }
        if (current.defenses.length > 0) {
          throw pfeIrisError(
            HttpStatus.CONFLICT,
            PfeIrisErrorCode.INVALID_TRANSITION,
            "Le remplacement des documents est verrouillé tant qu'une soutenance est programmée ou tenue.",
          );
        }

        const document = await tx.document.upsert({
          where: { assignmentId_type: { assignmentId, type } },
          update: {},
          create: { assignmentId, type },
        });

        const latest = await tx.documentVersion.findFirst({
          where: { documentId: document.id },
          orderBy: { version: 'desc' },
          select: { version: true },
        });
        const nextVersion = (latest?.version ?? 0) + 1;

        const version = await tx.documentVersion.create({
          data: {
            documentId: document.id,
            version: nextVersion,
            fileName: stored.fileName,
            storageKey: stored.storageKey,
            sizeBytes: stored.sizeBytes,
            sha256: stored.sha256,
            uploadedBy: caller.user.personId,
          },
        });

        await this.audit.record(
          {
            actorId: caller.user.personId,
            action: 'document.uploaded',
            entity: 'document_version',
            entityId: version.id,
            details: {
              assignmentId,
              type,
              version: version.version,
              fileName: version.fileName,
              sizeBytes: version.sizeBytes,
              sha256: version.sha256,
            },
          },
          tx,
        );

        return version;
      });

      if (type === 'authorization') {
        await this.notifications.notify(existing.studentId, {
          type: 'authorization.deposited',
          message: "L'autorisation de soutenance a été déposée par votre encadrant.",
          link: `/pfe-iris/dossiers/${assignmentId}`,
        });
      }

      return toDocumentVersionResponse(type, created);
    } catch (error) {
      await this.storage.deletePdf(stored.storageKey);
      throw error;
    }
  }

  async openVersionContent(
    caller: RequestCaller,
    versionId: string,
  ): Promise<{ stream: ReadStream; fileName: string }> {
    if (!isUuid(versionId)) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        NOT_FOUND_DOCUMENT,
      );
    }

    const version = await this.prisma.documentVersion.findUnique({
      where: { id: versionId },
      include: {
        document: {
          include: {
            assignment: {
              include: DOSSIER_INCLUDE,
            },
          },
        },
      },
    });

    if (!version || !canReadDossier(caller, version.document.assignment)) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        NOT_FOUND_DOCUMENT,
      );
    }

    const stream = await this.storage.openPdfStream(version.storageKey);
    return { stream, fileName: version.fileName };
  }

  async getHistory(assignmentId: string): Promise<DossierHistoryResponse> {
    if (!isUuid(assignmentId)) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        NOT_FOUND_DOSSIER,
      );
    }

    const assignment = await this.prisma.assignment.findUnique({
      where: { id: assignmentId },
      select: { id: true },
    });
    if (!assignment) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        NOT_FOUND_DOSSIER,
      );
    }

    const versions = await this.prisma.documentVersion.findMany({
      where: { document: { assignmentId } },
      include: { document: { select: { type: true } } },
      orderBy: [{ createdAt: 'asc' }, { version: 'asc' }],
    });

    return {
      data: versions.map((row) =>
        toDocumentVersionResponse(row.document.type as DocumentType, row),
      ),
    };
  }
}
