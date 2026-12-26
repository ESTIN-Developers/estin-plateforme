import { Injectable, type StreamableFile } from '@nestjs/common';
import { recordAudit } from '../audit/audit.js';
import { academicYearOf } from '../common/academic-year.js';
import { isAdmin, isTeacher, type Caller } from '../common/caller.js';
import { Clock } from '../common/clock.js';
import {
  assertUuid,
  forbidden,
  moduleError,
  notFound,
  validationFailed,
} from '../common/errors.js';
import { PrismaService } from '../database/prisma.service.js';
import type { DocumentVersion, Prisma } from '../generated/prisma/client.js';
import { notify } from '../notifications/notifications.service.js';
import { DocumentStorage } from '../storage/document-storage.js';
import { recordPdf, type UploadedPdf } from '../storage/pdf-upload.js';
import { pdfAttachment, toPdfVersionView, type PdfVersionView } from '../storage/pdf-version.js';
import { DOCUMENT_TYPES, lockPfeFile, missingDocuments, type DocumentType } from './pfe-file.js';

const FILE_STATUSES = ['complete', 'incomplete'] as const;
type FileStatus = (typeof FILE_STATUSES)[number];

export interface DocumentVersionView extends PdfVersionView {
  type: DocumentType;
}

export interface PfeFileView {
  /** Identifiant de l'affectation. */
  id: string;
  studentId: string;
  subjectId: string;
  subjectTitle: string;
  supervisorId: string;
  academicYear: string;
  status: FileStatus;
  missingDocuments: DocumentType[];
  /** Dernière version de chaque pièce déposée, dans l'ordre des pièces. */
  documents: DocumentVersionView[];
  defenseId: string | null;
  assignedAt: string;
}

const WITH_LATEST_VERSIONS = {
  subject: true,
  defense: { select: { id: true, examiners: { select: { teacherId: true } } } },
  documents: { orderBy: { version: 'desc' }, distinct: ['type'] },
} as const satisfies Prisma.AssignmentInclude;

type FileRow = Prisma.AssignmentGetPayload<{ include: typeof WITH_LATEST_VERSIONS }>;

/** Ce que le droit de déposer regarde. */
interface FileParties {
  studentId: string;
  subject: { supervisorId: string };
  defense: object | null;
}

const UNKNOWN_FILE = "Ce dossier n'existe pas.";
const UNKNOWN_DOCUMENT = "Ce document n'existe pas.";

/** Les examinateurs lisent le dossier tant qu'ils sont au jury ; ils n'y déposent rien. */
const canSee = (caller: Caller, file: FileRow) =>
  isAdmin(caller) ||
  file.studentId === caller.personId ||
  file.subject.supervisorId === caller.personId ||
  file.defense?.examiners.some(({ teacherId }) => teacherId === caller.personId) === true;

/** L'autorisation revient à l'encadrant, le mémoire et le rapport de plagiat à l'étudiant. */
function assertCanUpload(caller: Caller, file: FileParties, type: DocumentType): void {
  const uploader = type === 'authorization' ? file.subject.supervisorId : file.studentId;
  if (caller.personId !== uploader) throw forbidden();
  if (file.defense) {
    throw moduleError(
      409,
      'FILE_LOCKED',
      'La soutenance est programmée : les pièces du dossier ne peuvent plus être remplacées.',
    );
  }
}

function parseType(value: string): DocumentType {
  const type = DOCUMENT_TYPES.find((candidate) => candidate === value);
  if (type) return type;
  throw validationFailed([
    { path: 'type', rule: 'NOT_ALLOWED', message: 'Ce type de pièce est inconnu.' },
  ]);
}

function parseStatus(value: string | undefined): FileStatus | undefined {
  if (!value) return undefined;
  const status = FILE_STATUSES.find((candidate) => candidate === value);
  if (status) return status;
  throw validationFailed([
    { path: 'query.status', rule: 'NOT_ALLOWED', message: 'Ce filtre est invalide.' },
  ]);
}

const toVersionView = (row: DocumentVersion): DocumentVersionView => ({
  ...toPdfVersionView(row),
  type: row.type as DocumentType,
});

function toFileView(row: FileRow): PfeFileView {
  const missing = missingDocuments(row.documents);
  return {
    id: row.id,
    studentId: row.studentId,
    subjectId: row.subjectId,
    subjectTitle: row.subject.title,
    supervisorId: row.subject.supervisorId,
    academicYear: row.subject.academicYear,
    status: missing.length === 0 ? 'complete' : 'incomplete',
    missingDocuments: missing,
    documents: DOCUMENT_TYPES.flatMap((type) =>
      row.documents.filter((document) => document.type === type).map(toVersionView),
    ),
    defenseId: row.defense?.id ?? null,
    assignedAt: row.createdAt.toISOString(),
  };
}

/**
 * Dossiers de PFE (PFE-18 à PFE-22) : un par affectation active, avec l'autorisation de
 * soutenance, le mémoire et le rapport de plagiat ; toutes les versions sont gardées.
 */
@Injectable()
export class DocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: DocumentStorage,
    private readonly clock: Clock,
  ) {}

  /**
   * - scolarité : les dossiers de l'année en cours ;
   * - enseignant : ceux de ses étudiants de l'année en cours ;
   * - étudiant : le sien.
   */
  async list(caller: Caller, status: string | undefined): Promise<PfeFileView[]> {
    const wanted = parseStatus(status);
    const academicYear = academicYearOf(this.clock.now());
    let scope: Prisma.AssignmentWhereInput = { studentId: caller.personId };
    if (isAdmin(caller)) scope = { subject: { academicYear } };
    else if (isTeacher(caller)) {
      scope = { subject: { academicYear, supervisorId: caller.personId } };
    }
    const rows = await this.prisma.assignment.findMany({
      where: { ...scope, status: 'active' },
      include: WITH_LATEST_VERSIONS,
      orderBy: [{ studentId: 'asc' }, { createdAt: 'asc' }],
    });
    return rows.map(toFileView).filter((file) => !wanted || file.status === wanted);
  }

  async get(caller: Caller, id: string): Promise<PfeFileView> {
    return toFileView(await this.visibleFile(caller, id));
  }

  /** Toutes les versions d'une pièce, de la plus récente à la plus ancienne. */
  async versions(caller: Caller, id: string, type: string): Promise<DocumentVersionView[]> {
    const wanted = parseType(type);
    await this.visibleFile(caller, id);
    const rows = await this.prisma.documentVersion.findMany({
      where: { assignmentId: id, type: wanted },
      orderBy: { version: 'desc' },
    });
    return rows.map(toVersionView);
  }

  /** La version doit appartenir au dossier : connaître son identifiant ne suffit pas. */
  async content(caller: Caller, id: string, versionId: string): Promise<StreamableFile> {
    await this.visibleFile(caller, id);
    assertUuid(versionId, UNKNOWN_DOCUMENT);
    const row = await this.prisma.documentVersion.findUnique({
      where: { id: versionId, assignmentId: id },
    });
    if (!row) throw notFound(UNKNOWN_DOCUMENT);
    return pdfAttachment(this.storage, row);
  }

  async assertMayUpload(caller: Caller, id: string, type: string): Promise<void> {
    const wanted = parseType(type);
    assertCanUpload(caller, await this.visibleFile(caller, id), wanted);
  }

  /**
   * Ajoute une version de la pièce et prévient l'autre partie. Les droits sont revérifiés sous le
   * verrou du dossier : une programmation ou une annulation a pu passer pendant l'envoi.
   */
  async upload(
    caller: Caller,
    id: string,
    type: string,
    file: UploadedPdf | undefined,
  ): Promise<DocumentVersionView> {
    const wanted = parseType(type);
    return recordPdf(this.storage, file, (pdf) =>
      this.prisma.$transaction(async (tx) => {
        const locked = await lockPfeFile(tx, id);
        if (locked?.status !== 'active') throw notFound(UNKNOWN_FILE);
        assertCanUpload(caller, locked, wanted);

        const { _max } = await tx.documentVersion.aggregate({
          where: { assignmentId: id, type: wanted },
          _max: { version: true },
        });
        const row = await tx.documentVersion.create({
          data: {
            ...pdf,
            assignmentId: id,
            type: wanted,
            version: (_max.version ?? 0) + 1,
            uploadedBy: caller.personId,
          },
        });
        const { title, supervisorId } = locked.subject;
        await recordAudit(tx, {
          actorId: caller.personId,
          action: 'document_uploaded',
          entityType: 'document',
          entityId: row.id,
          details: {
            fileId: id,
            document: wanted,
            version: String(row.version),
            fileName: row.fileName,
            sha256: row.sha256,
            studentId: locked.studentId,
            title,
          },
        });
        await notify(tx, {
          recipientId: caller.personId === locked.studentId ? supervisorId : locked.studentId,
          type: 'document_uploaded',
          params: {
            subjectId: locked.subjectId,
            title,
            document: wanted,
            uploadedBy: caller.personId,
          },
          link: `/dossiers/${id}`,
        });
        return toVersionView(row);
      }),
    );
  }

  /** Un dossier d'autrui, ou d'une affectation annulée, répond 404. */
  private async visibleFile(caller: Caller, id: string): Promise<FileRow> {
    assertUuid(id, UNKNOWN_FILE);
    const file = await this.prisma.assignment.findUnique({
      where: { id, status: 'active' },
      include: WITH_LATEST_VERSIONS,
    });
    if (!file || !canSee(caller, file)) throw notFound(UNKNOWN_FILE);
    return file;
  }
}
