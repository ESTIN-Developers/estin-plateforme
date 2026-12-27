import { Injectable } from '@nestjs/common';
import { academicYearOf } from '../common/academic-year.js';
import type { Caller } from '../common/caller.js';
import { Clock } from '../common/clock.js';
import { assertValid } from '../common/errors.js';
import { PrismaService } from '../database/prisma.service.js';
import { UPLOADED_TYPES, missingDocuments, type DocumentType } from '../documents/pfe-file.js';
import type { Prisma } from '../generated/prisma/client.js';
import { ReferenceData, specialtyOfStudent } from '../reference/reference-data.js';
import { isSpecialty, type Specialty } from '../reference/specialties.js';
import { DOMAINS } from '../subjects/subject-rules.js';
import { COMPLETE_FILE, filterErrors, oneOf, type Filters } from './filters.js';

export const SUMMARY_FILTERS = [
  'supervisorId',
  'domain',
  'specialty',
  'fileStatus',
  'scheduled',
] as const;
export type SummaryQuery = Filters<(typeof SUMMARY_FILTERS)[number]>;

export interface SummaryRow {
  /** Aussi l'identifiant du dossier. */
  assignmentId: string;
  studentId: string;
  /** `null` si le référentiel ne la désigne pas. */
  specialty: Specialty | null;
  subjectId: string;
  subjectTitle: string;
  domain: string | null;
  supervisorId: string;
  assignedAt: string;
  fileStatus: 'complete' | 'incomplete';
  missingDocuments: DocumentType[];
  defense: {
    id: string;
    status: string;
    startsAt: string;
    endsAt: string;
    roomId: string;
    presidentId: string | null;
  } | null;
}

const WITH_FILE_AND_DEFENSE = {
  subject: true,
  defense: { include: { slot: true, examiners: { where: { role: 'president' } } } },
  ...UPLOADED_TYPES,
} as const satisfies Prisma.AssignmentInclude;

type Row = Prisma.AssignmentGetPayload<{ include: typeof WITH_FILE_AND_DEFENSE }>;

function toRow(row: Row, specialty: Specialty | null): SummaryRow {
  const { subject, defense } = row;
  const missing = missingDocuments(row.documents);
  return {
    assignmentId: row.id,
    studentId: row.studentId,
    specialty,
    subjectId: subject.id,
    subjectTitle: subject.title,
    domain: subject.domain,
    supervisorId: subject.supervisorId,
    assignedAt: row.createdAt.toISOString(),
    fileStatus: missing.length === 0 ? 'complete' : 'incomplete',
    missingDocuments: missing,
    defense: defense && {
      id: defense.id,
      status: defense.status,
      startsAt: defense.slot.startsAt.toISOString(),
      endsAt: defense.slot.endsAt.toISOString(),
      roomId: defense.slot.roomId,
      presidentId: defense.examiners[0]?.teacherId ?? null,
    },
  };
}

function summaryWhere(academicYear: string, query: SummaryQuery): Prisma.AssignmentWhereInput {
  const { supervisorId, domain, fileStatus, scheduled } = query;
  const where: Prisma.AssignmentWhereInput = {
    status: 'active',
    subject: {
      academicYear,
      ...(supervisorId ? { supervisorId } : {}),
      ...(domain ? { domain } : {}),
    },
  };
  if (fileStatus) where.AND = fileStatus === 'complete' ? COMPLETE_FILE : { NOT: COMPLETE_FILE };
  if (scheduled) where.defense = scheduled === 'true' ? { isNot: null } : { is: null };
  return where;
}

/** Affectations actives de l'année, avec leur dossier et leur soutenance, pour l'export (PFE-16). */
@Injectable()
export class AssignmentSummaryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reference: ReferenceData,
    private readonly clock: Clock,
  ) {}

  async list(caller: Caller, query: SummaryQuery): Promise<SummaryRow[]> {
    assertValid(
      filterErrors(query, {
        supervisorId: (value) => /^ens-[0-9]{4}$/.test(value),
        domain: oneOf(DOMAINS),
        specialty: isSpecialty,
        fileStatus: oneOf(['complete', 'incomplete']),
        scheduled: oneOf(['true', 'false']),
      }),
    );
    const rows = await this.prisma.assignment.findMany({
      where: summaryWhere(academicYearOf(this.clock.now()), query),
      include: WITH_FILE_AND_DEFENSE,
      orderBy: [{ studentId: 'asc' }, { createdAt: 'asc' }],
    });
    // La spécialité n'est pas dans la base du module : le filtre s'applique après lecture.
    const students = await this.reference.students(
      caller,
      rows.map((row) => row.studentId),
    );
    return rows
      .map((row) => {
        const student = students.get(row.studentId);
        return toRow(row, student ? specialtyOfStudent(student) : null);
      })
      .filter((row) => !query.specialty || row.specialty === query.specialty);
  }
}
