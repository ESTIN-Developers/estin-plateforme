// Contenu du ZIP d'un dossier archivé (PFE-32) : les trois pièces, le rapport, puis le manifeste.
import { createHash } from 'node:crypto';
import type { DefenseView } from '../defenses/defense-record.js';
import { DOCUMENT_TYPES, type DocumentType } from '../documents/pfe-file.js';
import type { DefenseReportVersion, DocumentVersion } from '../generated/prisma/client.js';

type FileType = DocumentType | 'defense_report';

/** Noms des entrées, faits du type et de la version seuls : rien ne vient d'un utilisateur. */
const ENTRY_NAMES: Record<FileType, string> = {
  authorization: 'autorisation',
  thesis: 'memoire',
  plagiarism_report: 'plagiat',
  defense_report: 'pv-soutenance',
};

export interface ArchivedFile {
  type: FileType;
  entryName: string;
  version: DocumentVersion | DefenseReportVersion;
}

/** Les quatre PDF, dans l'ordre du ZIP ; il n'y a pas d'archive sans chacun d'eux. */
export function archivedFiles(
  defenseId: string,
  documents: readonly DocumentVersion[],
  report: DefenseReportVersion | undefined,
): ArchivedFile[] {
  const latest = [
    ...DOCUMENT_TYPES.map((type) => ({ type, version: documents.find((d) => d.type === type) })),
    { type: 'defense_report' as const, version: report },
  ];
  return latest.map(({ type, version }) => {
    if (!version) throw new Error(`Archive ${defenseId} : pièce absente (${type}).`);
    return { type, version, entryName: `${ENTRY_NAMES[type]}-v${version.version}.pdf` };
  });
}

/** Libellés lus dans le référentiel ; l'identifiant quand il ne les connaît pas. */
export interface Names {
  person: (id: string) => string;
  room: (id: string) => string;
}

export function manifestOf(
  defense: DefenseView,
  files: readonly ArchivedFile[],
  names: Names,
  generatedAt: Date,
) {
  const { studentId, supervisorId, slot } = defense;
  return {
    format: 1,
    generatedAt: generatedAt.toISOString(),
    defenseId: defense.id,
    assignmentId: defense.assignmentId,
    academicYear: defense.academicYear,
    studentId,
    studentName: names.person(studentId),
    subjectId: defense.subjectId,
    subjectTitle: defense.subjectTitle,
    supervisorId,
    supervisorName: names.person(supervisorId),
    jury: [...defense.examiners, { teacherId: supervisorId, role: 'supervisor' }].map(
      ({ teacherId, role }) => ({ teacherId, name: names.person(teacherId), role }),
    ),
    slot: {
      id: slot.id,
      roomId: slot.roomId,
      roomName: names.room(slot.roomId),
      startsAt: slot.startsAt,
      endsAt: slot.endsAt,
    },
    heldAt: defense.heldAt,
    archivedAt: defense.archivedAt,
    files: files.map(({ type, entryName, version }) => ({
      name: entryName,
      type,
      version: version.version,
      fileName: version.fileName,
      size: version.size,
      sha256: version.sha256,
      uploadedBy: version.uploadedBy,
      uploadedByName: names.person(version.uploadedBy),
      uploadedAt: version.createdAt.toISOString(),
    })),
  };
}

/** Relit un fichier en le comparant à ce qui a été déposé ; une différence interrompt l'envoi. */
export async function* verified(
  source: AsyncIterable<Buffer>,
  { size, sha256, storageKey }: ArchivedFile['version'],
): AsyncGenerator<Buffer> {
  const hash = createHash('sha256');
  let read = 0;
  for await (const chunk of source) {
    hash.update(chunk);
    read += chunk.length;
    yield chunk;
  }
  if (read !== size || hash.digest('hex') !== sha256) {
    throw new Error(`Le fichier stocké ${storageKey} ne correspond plus à celui déposé.`);
  }
}
