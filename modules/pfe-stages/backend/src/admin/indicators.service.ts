import { Injectable } from '@nestjs/common';
import { APPLICATION_STATUSES, type ApplicationStatus } from '../applications/application-rules.js';
import { academicYearOf } from '../common/academic-year.js';
import { Clock } from '../common/clock.js';
import { assertValid } from '../common/errors.js';
import { PrismaService, type Tx } from '../database/prisma.service.js';
import { DEFENSE_STATUSES, type DefenseStatus } from '../defenses/defense-rules.js';
import { DOCUMENT_TYPES, type DocumentType } from '../documents/pfe-file.js';
import { isSpecialty, type Specialty } from '../reference/specialties.js';
import { SUBJECT_STATUSES, type SubjectStatus } from '../subjects/subject-rules.js';
import {
  COMPLETE_FILE,
  SUBJECT_PROBLEMS,
  filterErrors,
  offeredSubjectsOf,
  subjectsOf,
  type Filters,
} from './filters.js';

export interface Indicators {
  academicYear: string;
  /** Le filtre appliqué aux chiffres ; `null` : toutes les spécialités. */
  specialty: Specialty | null;
  generatedAt: string;
  subjects: {
    byStatus: Record<SubjectStatus, number>;
    capacity: number;
    placesTaken: number;
    withoutApplication: number;
    withoutAssignment: number;
  };
  applications: { byStatus: Record<ApplicationStatus, number> };
  students: { applicants: number; assigned: number; unassigned: number };
  files: { complete: number; incomplete: number; missing: Record<DocumentType, number> };
  defenses: { byStatus: Record<DefenseStatus, number>; toSchedule: number; upcoming: number };
}

interface Scope {
  academicYear: string;
  specialty: Specialty | null;
  now: Date;
}

/** Un statut sans ligne vaut 0, il ne manque jamais. */
function byStatus<S extends string>(
  statuses: readonly S[],
  groups: { status: string; _count: number }[],
): Record<S, number> {
  return Object.fromEntries(
    statuses.map((status) => [status, groups.find((g) => g.status === status)?._count ?? 0]),
  ) as Record<S, number>;
}

async function subjectFigures(tx: Tx, { academicYear, specialty }: Scope) {
  const where = subjectsOf(academicYear, specialty);
  const offered = offeredSubjectsOf(academicYear, specialty);
  const groups = await tx.subject.groupBy({ by: ['status'], where, _count: true });
  const { _sum } = await tx.subject.aggregate({ where: offered, _sum: { capacity: true } });
  return {
    byStatus: byStatus(SUBJECT_STATUSES, groups),
    capacity: _sum.capacity ?? 0,
    placesTaken: await tx.assignment.count({ where: { status: 'active', subject: where } }),
    withoutApplication: await tx.subject.count({
      where: { ...offered, ...SUBJECT_PROBLEMS.no_application },
    }),
    withoutAssignment: await tx.subject.count({
      where: { ...offered, ...SUBJECT_PROBLEMS.no_assignment },
    }),
  };
}

async function applicationFigures(tx: Tx, { academicYear, specialty }: Scope) {
  const groups = await tx.application.groupBy({
    by: ['status'],
    where: { subject: subjectsOf(academicYear, specialty) },
    _count: true,
  });
  return { byStatus: byStatus(APPLICATION_STATUSES, groups) };
}

/**
 * Les étudiants ne sont connus que par leurs candidatures et affectations. `assigned` : un étudiant
 * a au plus une affectation active, les compter revient à compter les places prises.
 */
async function studentFigures(tx: Tx, { academicYear, specialty }: Scope, assigned: number) {
  const [row] = await tx.$queryRaw<{ applicants: number; unassigned: number }[]>`
    WITH scope AS (
      SELECT id FROM pfe_stages.subjects
      WHERE academic_year = ${academicYear}
        AND (${specialty}::text IS NULL OR specialties @> ARRAY[${specialty}::text])
    )
    SELECT
      count(DISTINCT c.student_id)::int AS applicants,
      (count(DISTINCT c.student_id) FILTER (WHERE NOT EXISTS (
        SELECT 1 FROM pfe_stages.assignments a JOIN scope ON scope.id = a.subject_id
        WHERE a.student_id = c.student_id AND a.status = 'active'
      )))::int AS unassigned
    FROM pfe_stages.applications c JOIN scope ON scope.id = c.subject_id`;
  return { applicants: row?.applicants ?? 0, assigned, unassigned: row?.unassigned ?? 0 };
}

async function fileAndDefenseFigures(tx: Tx, { academicYear, specialty, now }: Scope) {
  const active = { status: 'active', subject: subjectsOf(academicYear, specialty) };
  const total = await tx.assignment.count({ where: active });
  const complete = await tx.assignment.count({ where: { ...active, ...COMPLETE_FILE } });
  const missing: Record<DocumentType, number> = {
    authorization: 0,
    thesis: 0,
    plagiarism_report: 0,
  };
  for (const type of DOCUMENT_TYPES) {
    missing[type] = await tx.assignment.count({
      where: { ...active, documents: { none: { type } } },
    });
  }
  const groups = await tx.defense.groupBy({
    by: ['status'],
    where: { assignment: active },
    _count: true,
  });
  return {
    files: { complete, incomplete: total - complete, missing },
    defenses: {
      byStatus: byStatus(DEFENSE_STATUSES, groups),
      toSchedule: await tx.assignment.count({
        where: { ...active, ...COMPLETE_FILE, defense: { is: null } },
      }),
      upcoming: await tx.defense.count({
        where: { assignment: active, status: 'scheduled', slot: { startsAt: { gt: now } } },
      }),
    },
  };
}

/** Tableau de bord de l'année en cours (PFE-30), limité au besoin à une spécialité (PFE-33). */
@Injectable()
export class IndicatorsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {}

  async read(query: Filters<'specialty'>): Promise<Indicators> {
    assertValid(filterErrors(query, { specialty: isSpecialty }));
    const now = this.clock.now();
    const specialty = query.specialty && isSpecialty(query.specialty) ? query.specialty : null;
    const scope = { academicYear: academicYearOf(now), specialty, now };
    // Un seul instantané : les chiffres concordent même si les étudiants et les enseignants
    // continuent de travailler.
    return this.prisma.$transaction(
      async (tx) => {
        const subjects = await subjectFigures(tx, scope);
        return {
          academicYear: scope.academicYear,
          specialty,
          generatedAt: now.toISOString(),
          subjects,
          applications: await applicationFigures(tx, scope),
          students: await studentFigures(tx, scope, subjects.placesTaken),
          ...(await fileAndDefenseFigures(tx, scope)),
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }
}
