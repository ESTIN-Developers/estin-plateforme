import { Injectable, type StreamableFile } from '@nestjs/common';
import { recordAudit } from '../audit/audit.js';
import { isAdmin, type Caller } from '../common/caller.js';
import { Clock } from '../common/clock.js';
import { assertUuid, forbidden, moduleError, notFound } from '../common/errors.js';
import { PrismaService, type Tx } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { notify } from '../notifications/notifications.service.js';
import { DocumentStorage } from '../storage/document-storage.js';
import { recordPdf, type UploadedPdf } from '../storage/pdf-upload.js';
import { pdfAttachment, toPdfVersionView, type PdfVersionView } from '../storage/pdf-version.js';

export interface DefenseReportView extends PdfVersionView {
  defenseId: string;
}

const WITH_PARTICIPANTS = {
  assignment: { include: { subject: true } },
  examiners: true,
} as const satisfies Prisma.DefenseInclude;

type DefenseRow = Prisma.DefenseGetPayload<{ include: typeof WITH_PARTICIPANTS }>;

const UNKNOWN_DEFENSE = "Cette soutenance n'existe pas.";
const UNKNOWN_REPORT = "Ce rapport n'existe pas.";

const canSee = (caller: Caller, defense: DefenseRow) =>
  isAdmin(caller) ||
  [
    defense.assignment.studentId,
    defense.assignment.subject.supervisorId,
    ...defense.examiners.map((examiner) => examiner.teacherId),
  ].includes(caller.personId);

/** Seul le président de ce jury dépose, une fois la soutenance tenue et avant son archivage. */
function assertCanUpload(caller: Caller, defense: DefenseRow): void {
  const presides = defense.examiners.some(
    (examiner) => examiner.role === 'president' && examiner.teacherId === caller.personId,
  );
  if (!presides) throw forbidden();
  if (defense.status !== 'held' && defense.status !== 'report_submitted') {
    throw moduleError(
      409,
      'DEFENSE_REPORT_NOT_ALLOWED',
      'Le rapport se dépose une fois la soutenance tenue, et avant son archivage.',
    );
  }
}

const toReportView = (row: Prisma.DefenseReportVersionGetPayload<object>): DefenseReportView => ({
  ...toPdfVersionView(row),
  defenseId: row.defenseId,
});

async function lockDefense(tx: Tx, id: string): Promise<DefenseRow> {
  await tx.$executeRaw`SELECT 1 FROM pfe_stages.defenses WHERE id = ${id}::uuid FOR UPDATE`;
  const defense = await tx.defense.findUnique({ where: { id }, include: WITH_PARTICIPANTS });
  if (!defense) throw notFound(UNKNOWN_DEFENSE);
  return defense;
}

/**
 * Rapport (PV) de soutenance (PFE-29) : le président du jury le dépose, chaque dépôt est une
 * nouvelle version. La scolarité et les participants le lisent.
 */
@Injectable()
export class DefenseReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: DocumentStorage,
    private readonly clock: Clock,
  ) {}

  /** De la version la plus récente à la plus ancienne. */
  async versions(caller: Caller, defenseId: string): Promise<DefenseReportView[]> {
    await this.visibleDefense(caller, defenseId);
    const rows = await this.prisma.defenseReportVersion.findMany({
      where: { defenseId },
      orderBy: { version: 'desc' },
    });
    return rows.map(toReportView);
  }

  /** La version doit appartenir à la soutenance : connaître son identifiant ne suffit pas. */
  async content(caller: Caller, defenseId: string, versionId: string): Promise<StreamableFile> {
    await this.visibleDefense(caller, defenseId);
    assertUuid(versionId, UNKNOWN_REPORT);
    const row = await this.prisma.defenseReportVersion.findUnique({
      where: { id: versionId, defenseId },
    });
    if (!row) throw notFound(UNKNOWN_REPORT);
    return pdfAttachment(this.storage, row);
  }

  async assertMayUpload(caller: Caller, defenseId: string): Promise<void> {
    assertCanUpload(caller, await this.visibleDefense(caller, defenseId));
  }

  /**
   * Ajoute une version ; la première fait passer la soutenance à « rapport déposé ». L'étudiant et
   * l'encadrant sont prévenus. L'état est revérifié sous le verrou de la soutenance.
   */
  async upload(
    caller: Caller,
    defenseId: string,
    file: UploadedPdf | undefined,
  ): Promise<DefenseReportView> {
    return recordPdf(this.storage, file, (pdf) =>
      this.prisma.$transaction(async (tx) => {
        const defense = await lockDefense(tx, defenseId);
        assertCanUpload(caller, defense);

        const { _max } = await tx.defenseReportVersion.aggregate({
          where: { defenseId },
          _max: { version: true },
        });
        const row = await tx.defenseReportVersion.create({
          data: {
            ...pdf,
            defenseId,
            version: (_max.version ?? 0) + 1,
            uploadedBy: caller.personId,
          },
        });
        if (defense.status === 'held') {
          await tx.defense.update({
            where: { id: defenseId },
            data: { status: 'report_submitted', updatedAt: this.clock.now() },
          });
        }
        await this.announce(tx, caller, defense, row);
        return toReportView(row);
      }),
    );
  }

  private async announce(
    tx: Tx,
    caller: Caller,
    defense: DefenseRow,
    row: Prisma.DefenseReportVersionGetPayload<object>,
  ): Promise<void> {
    const { studentId, subject } = defense.assignment;
    await recordAudit(tx, {
      actorId: caller.personId,
      action: 'defense_report_uploaded',
      entityType: 'defense_report',
      entityId: row.id,
      details: {
        defenseId: defense.id,
        version: String(row.version),
        fileName: row.fileName,
        sha256: row.sha256,
        studentId,
        title: subject.title,
      },
    });
    for (const recipientId of [studentId, subject.supervisorId]) {
      await notify(tx, {
        recipientId,
        type: 'defense_report_uploaded',
        params: {
          subjectId: subject.id,
          title: subject.title,
          defenseId: defense.id,
          uploadedBy: caller.personId,
        },
        link: `/soutenances/${defense.id}`,
      });
    }
  }

  /** La soutenance d'autrui répond 404. */
  private async visibleDefense(caller: Caller, id: string): Promise<DefenseRow> {
    assertUuid(id, UNKNOWN_DEFENSE);
    const defense = await this.prisma.defense.findUnique({
      where: { id },
      include: WITH_PARTICIPANTS,
    });
    if (!defense || !canSee(caller, defense)) throw notFound(UNKNOWN_DEFENSE);
    return defense;
  }
}
