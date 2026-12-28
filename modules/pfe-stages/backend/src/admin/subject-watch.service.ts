import { Injectable } from '@nestjs/common';
import { academicYearOf } from '../common/academic-year.js';
import { Clock } from '../common/clock.js';
import { assertValid } from '../common/errors.js';
import { PrismaService } from '../database/prisma.service.js';
import { isSpecialty } from '../reference/specialties.js';
import {
  SUBJECT_PROBLEMS,
  filterErrors,
  offeredSubjectsOf,
  oneOf,
  type Filters,
} from './filters.js';

export interface WatchedSubject {
  subjectId: string;
  title: string;
  supervisorId: string;
  domain: string | null;
  specialties: string[];
  status: string;
  capacity: number;
  /** Candidatures non retirées. */
  applications: number;
  pendingApplications: number;
  assigned: number;
}

const isProblem = (value: string): value is keyof typeof SUBJECT_PROBLEMS =>
  oneOf(Object.keys(SUBJECT_PROBLEMS))(value);

/** Sujets offerts de l'année, ceux qui attirent le moins en premier (PFE-17). */
@Injectable()
export class SubjectWatchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {}

  async list(query: Filters<'problem' | 'specialty'>): Promise<WatchedSubject[]> {
    assertValid(filterErrors(query, { problem: isProblem, specialty: isSpecialty }));
    const { problem, specialty } = query;
    const where = {
      ...offeredSubjectsOf(academicYearOf(this.clock.now()), specialty),
      ...(problem && isProblem(problem) ? SUBJECT_PROBLEMS[problem] : {}),
    };
    const [subjects, groups] = await Promise.all([
      this.prisma.subject.findMany({
        where,
        include: { _count: { select: { assignments: { where: { status: 'active' } } } } },
      }),
      this.prisma.application.groupBy({
        by: ['subjectId', 'status'],
        where: { subject: where, status: { not: 'withdrawn' } },
        _count: true,
      }),
    ]);
    const applications = new Map<string, { total: number; pending: number }>();
    for (const { subjectId, status, _count } of groups) {
      const counts = applications.get(subjectId) ?? { total: 0, pending: 0 };
      counts.total += _count;
      if (status === 'pending') counts.pending = _count;
      applications.set(subjectId, counts);
    }
    return subjects
      .map((subject) => ({
        subjectId: subject.id,
        title: subject.title,
        supervisorId: subject.supervisorId,
        domain: subject.domain,
        specialties: subject.specialties,
        status: subject.status,
        capacity: subject.capacity,
        applications: applications.get(subject.id)?.total ?? 0,
        pendingApplications: applications.get(subject.id)?.pending ?? 0,
        assigned: subject._count.assignments,
      }))
      .sort(
        (a, b) =>
          a.applications - b.applications ||
          a.title.localeCompare(b.title, 'fr') ||
          a.subjectId.localeCompare(b.subjectId),
      );
  }
}
