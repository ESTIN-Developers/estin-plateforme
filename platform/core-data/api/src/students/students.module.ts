import { Controller, Get, Injectable, Module, Param, Query } from '@nestjs/common';
import {
  CORE_DATA_ID_PATTERNS,
  type Student,
  type StudentPage,
} from '@estin/core-data-contracts';
import { CurrentUser, Roles, type AuthenticatedUser } from '@estin/identity-auth';
import {
  ALL_ROLES,
  assertStudentReadScope,
  projectStudent,
  STAFF_ROLES,
} from '../common/auth.js';
import { currentAcademicYearId } from '../common/current-year.js';
import { assertPattern, notFound } from '../common/errors.js';
import { levelToPrisma, mapStudent } from '../common/mappers.js';
import {
  matches,
  orderByIds,
  paginate,
  QueryReader,
  sortItems,
  toSearchParams,
} from '../common/query.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

const LEVELS = ['1CP', '2CP', '1CS', '2CS', '3CS'] as const;
const STUDENT_STATUSES = ['enrolled', 'suspended', 'withdrawn', 'graduated'] as const;
const SORTS = [
  'lastName',
  '-lastName',
  'registrationNumber',
  '-registrationNumber',
  'id',
  '-id',
] as const;

/** Ligne d'inscription avec l'identité et la promotion nécessaires à la projection. */
type EnrollmentRow = Awaited<ReturnType<StudentsService['findEnrollments']>>[number];

@Injectable()
export class StudentsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(search: URLSearchParams, user: AuthenticatedUser): Promise<StudentPage> {
    const reader = new QueryReader(search, [
      'page',
      'pageSize',
      'q',
      'ids',
      'cohortId',
      'groupId',
      'departmentId',
      'level',
      'academicYearId',
      'status',
      'sort',
    ]);
    const page = reader.page();
    const pageSize = reader.pageSize();
    const q = reader.q();
    const ids = reader.list('ids', { max: 100, maxLength: 40 });
    const cohortId = reader.pattern('cohortId', CORE_DATA_ID_PATTERNS.cohort);
    const groupId = reader.pattern('groupId', CORE_DATA_ID_PATTERNS.group);
    const departmentId = reader.pattern('departmentId', CORE_DATA_ID_PATTERNS.department);
    const level = reader.enum('level', LEVELS);
    const status = reader.enum('status', STUDENT_STATUSES);
    const requestedYearId = reader.pattern(
      'academicYearId',
      CORE_DATA_ID_PATTERNS.academicYear,
    );
    const sort = reader.sort(SORTS, 'lastName');

    // `?ids=`, `?cohortId=` et `?groupId=` portent déjà l'année ; sinon, année en cours.
    const scoped = ids !== undefined || cohortId !== undefined || groupId !== undefined;
    const academicYearId =
      requestedYearId ?? (scoped ? undefined : await currentAcademicYearId(this.prisma));

    const rows = await this.findEnrollments({
      ...(academicYearId === undefined ? {} : { academicYearId }),
      ...(cohortId === undefined ? {} : { cohortId }),
      ...(groupId === undefined ? {} : { groupId }),
      ...(status === undefined ? {} : { status }),
      ...(ids === undefined ? {} : { studentId: { in: ids } }),
      ...(departmentId === undefined && level === undefined
        ? {}
        : {
            cohort: {
              ...(departmentId === undefined ? {} : { departmentId }),
              ...(level === undefined ? {} : { level: levelToPrisma(level) }),
            },
          }),
    });

    const filtered = rows.filter((row) =>
      matches(
        q,
        row.student.lastName,
        row.student.firstName,
        row.student.registrationNumber,
        row.student.institutionalEmail,
        row.student.id,
      ),
    );

    const ordered =
      ids !== undefined && !reader.has('sort')
        ? this.orderRowsByIds(filtered, ids)
        : this.sortRows(filtered, sort);

    const data = ordered.map((row) => projectStudent(mapStudent(row.student, row), user));
    return paginate(data, page, pageSize);
  }

  async get(studentId: string, user: AuthenticatedUser): Promise<Student> {
    assertPattern(studentId, CORE_DATA_ID_PATTERNS.student, 'path.studentId');
    const row = await this.prisma.student.findUnique({
      where: { id: studentId },
      include: {
        enrollments: {
          include: { cohort: true },
          orderBy: { academicYearId: 'desc' },
        },
      },
    });
    if (row === null) {
      notFound(studentId);
    }
    assertStudentReadScope(user, studentId);

    const enrollment = row.enrollments[0];
    if (enrollment === undefined) {
      // La fiche exposée est la projection d'une inscription : sans inscription, il n'y a pas de
      // promotion, de groupe ni de statut à renvoyer, et le contrat exige ces champs.
      notFound(studentId);
    }
    return projectStudent(mapStudent(row, enrollment), user);
  }

  /** Une seule requête avec jointure : pas de N+1 sur la liste. */
  private findEnrollments(where: Prisma.EnrollmentWhereInput) {
    return this.prisma.enrollment.findMany({
      where,
      include: { student: true, cohort: true },
    });
  }

  private orderRowsByIds(rows: EnrollmentRow[], ids: readonly string[]): EnrollmentRow[] {
    const wrappers = rows.map((row) => ({ id: row.student.id, row }));
    return orderByIds(wrappers, ids).map((wrapper) => wrapper.row);
  }

  private sortRows(rows: EnrollmentRow[], sort: (typeof SORTS)[number]): EnrollmentRow[] {
    const key = sort.replace(/^-/, '');
    const direction = sort.startsWith('-') ? -1 : 1;
    const wrappers = rows.map((row) => ({
      id: row.student.id,
      lastName: row.student.lastName,
      registrationNumber: row.student.registrationNumber,
      row,
    }));
    return sortItems(wrappers, key, direction).map((wrapper) => wrapper.row);
  }
}

@Controller('students')
export class StudentsController {
  constructor(private readonly service: StudentsService) {}

  @Roles(...STAFF_ROLES)
  @Get()
  list(
    @Query() query: Record<string, string | string[] | undefined>,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<StudentPage> {
    return this.service.list(toSearchParams(query), user);
  }

  @Roles(...ALL_ROLES)
  @Get(':studentId')
  get(
    @Param('studentId') studentId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<Student> {
    return this.service.get(studentId, user);
  }
}

@Module({
  controllers: [StudentsController],
  providers: [StudentsService],
})
export class StudentsModule {}
