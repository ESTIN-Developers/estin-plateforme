import { Controller, Get, Injectable, Module, Param, Query } from '@nestjs/common';
import { CORE_DATA_ID_PATTERNS, type AcademicYear } from '@estin/core-data-contracts';
import { Roles } from '@estin/identity-auth';
import { ALL_ROLES } from '../common/auth.js';
import { assertPattern, notFound } from '../common/errors.js';
import { mapAcademicYear } from '../common/mappers.js';
import { QueryReader, toSearchParams } from '../common/query.js';
import { PrismaService } from '../prisma/prisma.service.js';

const ACADEMIC_YEAR_STATUSES = ['planned', 'current', 'closed'] as const;

@Injectable()
export class AcademicYearsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(status: (typeof ACADEMIC_YEAR_STATUSES)[number] | undefined): Promise<AcademicYear[]> {
    const rows = await this.prisma.academicYear.findMany({
      where: status === undefined ? {} : { status },
      orderBy: { startDate: 'desc' },
      include: { semesters: { orderBy: { number: 'asc' } } },
    });
    return rows.map(mapAcademicYear);
  }

  async get(academicYearId: string): Promise<AcademicYear> {
    assertPattern(academicYearId, CORE_DATA_ID_PATTERNS.academicYear, 'path.academicYearId');
    const row = await this.prisma.academicYear.findUnique({
      where: { id: academicYearId },
      include: { semesters: { orderBy: { number: 'asc' } } },
    });
    if (row === null) {
      notFound(academicYearId);
    }
    return mapAcademicYear(row);
  }
}

@Controller('academic-years')
export class AcademicYearsController {
  constructor(private readonly service: AcademicYearsService) {}

  @Roles(...ALL_ROLES)
  @Get()
  async list(
    @Query() query: Record<string, string | string[] | undefined>,
  ): Promise<{ data: AcademicYear[] }> {
    const reader = new QueryReader(toSearchParams(query), ['status']);
    const status = reader.enum('status', ACADEMIC_YEAR_STATUSES);
    return { data: await this.service.list(status) };
  }

  @Roles(...ALL_ROLES)
  @Get(':academicYearId')
  get(@Param('academicYearId') academicYearId: string): Promise<AcademicYear> {
    return this.service.get(academicYearId);
  }
}

@Module({
  controllers: [AcademicYearsController],
  providers: [AcademicYearsService],
})
export class AcademicYearsModule {}
