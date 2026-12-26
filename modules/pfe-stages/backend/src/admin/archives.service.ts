import { Readable } from 'node:stream';
import { Injectable, StreamableFile } from '@nestjs/common';
import { ACADEMIC_YEAR_PATTERN, academicYearOf } from '../common/academic-year.js';
import type { Caller } from '../common/caller.js';
import { Clock } from '../common/clock.js';
import { assertUuid, assertValid, notFound } from '../common/errors.js';
import { PrismaService } from '../database/prisma.service.js';
import { DEFENSE_INCLUDE, toDefenseView, type DefenseView } from '../defenses/defense-record.js';
import type { DocumentVersionView } from '../documents/documents.service.js';
import { DOCUMENT_TYPES, type DocumentType } from '../documents/pfe-file.js';
import type { Prisma } from '../generated/prisma/client.js';
import { ReferenceData } from '../reference/reference-data.js';
import { DocumentStorage } from '../storage/document-storage.js';
import { attachmentDisposition } from '../storage/file-name.js';
import { toPdfVersionView } from '../storage/pdf-version.js';
import { lengthOf } from '../subjects/subject-rules.js';
import { archivedFiles, manifestOf, verified, type Names } from './archive-package.js';
import { invalidFilter, type Filters } from './filters.js';
import { zipStream, type ZipEntry } from './zip-stream.js';

export const ARCHIVE_FILTERS = ['academicYear', 'q'] as const;
export type ArchiveQuery = Filters<(typeof ARCHIVE_FILTERS)[number]>;

export interface ArchiveView extends DefenseView {
  /** Dernière version de chaque pièce, dans l'ordre des pièces. */
  documents: DocumentVersionView[];
}

const ARCHIVE_INCLUDE = {
  ...DEFENSE_INCLUDE,
  assignment: {
    include: {
      subject: true,
      documents: { orderBy: { version: 'desc' }, distinct: ['type'] },
    },
  },
} as const satisfies Prisma.DefenseInclude;

type ArchiveRow = Prisma.DefenseGetPayload<{ include: typeof ARCHIVE_INCLUDE }>;

const UNKNOWN_ARCHIVE = "Ce dossier archivé n'existe pas.";
const Q_MAX = 100;

function toArchiveView(row: ArchiveRow): ArchiveView {
  const { documents } = row.assignment;
  return {
    ...toDefenseView(row),
    documents: DOCUMENT_TYPES.flatMap((type) =>
      documents
        .filter((document) => document.type === type)
        .map((document) => ({
          ...toPdfVersionView(document),
          type: document.type as DocumentType,
        })),
    ),
  };
}

/** Présent mais vide : contrairement aux autres filtres, c'est une erreur. */
function assertArchiveQuery({ academicYear, q }: ArchiveQuery): void {
  const errors =
    academicYear !== undefined && !ACADEMIC_YEAR_PATTERN.test(academicYear)
      ? [invalidFilter('academicYear')]
      : [];
  const length = q === undefined ? null : lengthOf(q.trim());
  if (length === 0 || (length !== null && length > Q_MAX)) errors.push(invalidFilter('q'));
  assertValid(errors);
}

/** Dossiers de PFE archivés (PFE-32) : la liste, et chaque dossier entier en un ZIP. */
@Injectable()
export class ArchivesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reference: ReferenceData,
    private readonly storage: DocumentStorage,
    private readonly clock: Clock,
  ) {}

  /** De l'année demandée (en cours par défaut), du dernier archivé au premier. */
  async list(caller: Caller, query: ArchiveQuery): Promise<ArchiveView[]> {
    assertArchiveQuery(query);
    const academicYear = query.academicYear ?? academicYearOf(this.clock.now());
    const rows = await this.prisma.defense.findMany({
      where: { status: 'archived', assignment: { subject: { academicYear } } },
      include: ARCHIVE_INCLUDE,
      orderBy: [{ archivedAt: 'desc' }, { id: 'asc' }],
    });
    const q = query.q?.trim();
    return (q ? await this.matching(caller, rows, q) : rows).map(toArchiveView);
  }

  /**
   * Le ZIP d'un dossier archivé. Tous les fichiers sont ouverts avant le premier octet : un fichier
   * absent donne une erreur, pas une archive tronquée.
   */
  async content(caller: Caller, defenseId: string): Promise<StreamableFile> {
    assertUuid(defenseId, UNKNOWN_ARCHIVE);
    const row = await this.prisma.defense.findUnique({
      where: { id: defenseId, status: 'archived' },
      include: ARCHIVE_INCLUDE,
    });
    if (!row) throw notFound(UNKNOWN_ARCHIVE);
    const files = archivedFiles(row.id, row.assignment.documents, row.reports[0]);
    const [person, rooms] = await Promise.all([
      this.personNames(caller, [row]),
      this.reference.rooms(caller, [row.slot.roomId]),
    ]);
    const names: Names = { person, room: (id) => rooms.get(id)?.label ?? id };
    const generatedAt = this.clock.now();
    const manifest = manifestOf(toDefenseView(row), files, names, generatedAt);

    const sources = await this.openAll(files);
    const entries: ZipEntry[] = sources.map(({ source, file }) => ({
      name: file.entryName,
      modifiedAt: file.version.createdAt,
      content: verified(source, file.version),
    }));
    entries.push({
      name: 'manifest.json',
      modifiedAt: generatedAt,
      content: [Buffer.from(JSON.stringify(manifest, null, 2))],
    });
    const body = Readable.from(zipStream(entries), { objectMode: false });
    // Envoi fini ou abandonné par le client : les fichiers pas encore lus se ferment aussi.
    body.once('close', () => sources.forEach(({ source }) => source.destroy()));
    return new StreamableFile(body, {
      type: 'application/zip',
      disposition: attachmentDisposition(`dossier-pfe-${row.id}.zip`),
    });
  }

  /** Les noms ne sont pas dans la base : la recherche les demande au référentiel. */
  private async matching(caller: Caller, rows: ArchiveRow[], q: string): Promise<ArchiveRow[]> {
    const nameOf = await this.personNames(caller, rows);
    const needle = q.toLocaleLowerCase('fr');
    return rows.filter(({ assignment: { studentId, subject } }) =>
      [
        subject.title,
        studentId,
        nameOf(studentId),
        subject.supervisorId,
        nameOf(subject.supervisorId),
      ].some((text) => text.toLocaleLowerCase('fr').includes(needle)),
    );
  }

  /** Nom de chaque participant, ou son identifiant si le référentiel ne le connaît pas. */
  private async personNames(caller: Caller, rows: ArchiveRow[]): Promise<Names['person']> {
    const [students, teachers] = await Promise.all([
      this.reference.students(
        caller,
        rows.map((row) => row.assignment.studentId),
      ),
      this.reference.teachers(
        caller,
        rows.flatMap((row) => [
          row.assignment.subject.supervisorId,
          ...row.examiners.map((examiner) => examiner.teacherId),
        ]),
      ),
    ]);
    const people = new Map<string, { firstName: string; lastName: string }>([
      ...students,
      ...teachers,
    ]);
    return (id) => {
      const person = people.get(id);
      return person ? `${person.firstName} ${person.lastName}` : id;
    };
  }

  private async openAll(files: ReturnType<typeof archivedFiles>) {
    const opened = await Promise.allSettled(
      files.map(async (file) => ({
        file,
        source: await this.storage.open(file.version.storageKey),
      })),
    );
    const sources = opened.flatMap((result) =>
      result.status === 'fulfilled' ? [result.value] : [],
    );
    // Une erreur de lecture ressort quand le flux est lu ; sans écouteur, elle arrêterait le
    // processus si elle arrivait avant.
    sources.forEach(({ source }) => source.on('error', () => undefined));
    const failure = opened.find((result) => result.status === 'rejected');
    if (failure) {
      sources.forEach(({ source }) => source.destroy());
      throw failure.reason;
    }
    return sources;
  }
}
