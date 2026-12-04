import { Controller, Get, Injectable, Module, Param, Query } from '@nestjs/common';
import {
  CORE_DATA_ID_PATTERNS,
  type Cohort,
  type CohortPage,
} from '@estin/core-data-contracts';
import { Roles } from '@estin/identity-auth';
import { ALL_ROLES } from '../common/auth.js';
import { currentAcademicYearId } from '../common/current-year.js';
import { assertPattern, notFound } from '../common/errors.js';
import { levelToPrisma, mapCohort } from '../common/mappers.js';
import { paginate, QueryReader, toSearchParams } from '../common/query.js';
import { PrismaService } from '../prisma/prisma.service.js';

const LEVELS = ['1CP', '2CP', '1CS', '2CS', '3CS'] as const;
const CYCLES = ['preparatory', 'higher'] as const;

@Injectable()
export class CohortsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(search: URLSearchParams): Promise<CohortPage> {
    const reader = new QueryReader(search, [
      'page',
      'pageSize',
      'ids',
      'academicYearId',
      'departmentId',
      'level',
      'cycle',
    ]);
    const page = reader.page();
    const pageSize = reader.pageSize();
    const ids = reader.list('ids', { max: 100, maxLength: 40 });
    const requestedYearId = reader.pattern('academicYearId', CORE_DATA_ID_PATTERNS.academicYear);
    const departmentId = reader.pattern('departmentId', CORE_DATA_ID_PATTERNS.department);
    const level = reader.enum('level', LEVELS);
    const cycle = reader.enum('cycle', CYCLES);

    // Par défaut, les promotions de l'année en cours ; `?ids=` porte déjà la sélection.
    const academicYearId =
      requestedYearId ?? (ids === undefined ? await currentAcademicYearId(this.prisma) : undefined);

    const rows = await this.prisma.cohort.findMany({
      where: {
        ...(ids === undefined ? {} : { id: { in: ids } }),
        ...(academicYearId === undefined ? {} : { academicYearId }),
        ...(departmentId === undefined ? {} : { departmentId }),
        ...(level === undefined ? {} : { level: levelToPrisma(level) }),
        ...(cycle === undefined ? {} : { cycle }),
      },
      include: {
        groups: true,
        _count: { select: { enrollments: true } },
      },
      orderBy: [{ code: 'asc' }, { id: 'asc' }],
    });

    return paginate(rows.map(mapCohort), page, pageSize);
  }

  async get(cohortId: string): Promise<Cohort> {
    assertPattern(cohortId, CORE_DATA_ID_PATTERNS.cohort, 'path.cohortId');
    const row = await this.prisma.cohort.findUnique({
      where: { id: cohortId },
      include: {
        groups: true,
        _count: { select: { enrollments: true } },
      },
    });
    if (row === null) {
      notFound(cohortId);
    }
    return mapCohort(row);
  }
}

@Controller('cohorts')
export class CohortsController {
  constructor(private readonly service: CohortsService) {}

  @Roles(...ALL_ROLES)
  @Get()
  list(@Query() query: Record<string, string | string[] | undefined>): Promise<CohortPage> {
    return this.service.list(toSearchParams(query));
  }

  @Roles(...ALL_ROLES)
  @Get(':cohortId')
  get(@Param('cohortId') cohortId: string): Promise<Cohort> {
    return this.service.get(cohortId);
  }
}

@Module({
  controllers: [CohortsController],
  providers: [CohortsService],
})
export class CohortsModule {}
