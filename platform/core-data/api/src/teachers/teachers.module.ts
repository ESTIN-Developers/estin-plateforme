import { Controller, Get, Injectable, Module, Param, Query } from '@nestjs/common';
import {
  CORE_DATA_ID_PATTERNS,
  type Teacher,
  type TeacherPage,
} from '@estin/core-data-contracts';
import { Roles } from '@estin/identity-auth';
import { ALL_ROLES } from '../common/auth.js';
import { assertPattern, notFound } from '../common/errors.js';
import { mapTeacher } from '../common/mappers.js';
import {
  matches,
  orderByIds,
  paginate,
  QueryReader,
  sortItems,
  toSearchParams,
} from '../common/query.js';
import { PrismaService } from '../prisma/prisma.service.js';

const GRADES = ['PR', 'MCA', 'MCB', 'MAA', 'MAB'] as const;
const EMPLOYMENT_STATUSES = ['permanent', 'adjunct'] as const;
const SORTS = ['lastName', '-lastName', 'id', '-id'] as const;

@Injectable()
export class TeachersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(search: URLSearchParams): Promise<TeacherPage> {
    const reader = new QueryReader(search, [
      'page',
      'pageSize',
      'q',
      'ids',
      'departmentId',
      'grade',
      'employmentStatus',
      'active',
      'sort',
    ]);
    const page = reader.page();
    const pageSize = reader.pageSize();
    const q = reader.q();
    const ids = reader.list('ids', { max: 100, maxLength: 40 });
    const departmentId = reader.pattern('departmentId', CORE_DATA_ID_PATTERNS.department);
    const grade = reader.enum('grade', GRADES);
    const employmentStatus = reader.enum('employmentStatus', EMPLOYMENT_STATUSES);
    const active = reader.bool('active', true) ?? true;
    const sort = reader.sort(SORTS, 'lastName');

    const rows = await this.prisma.teacher.findMany({
      where: {
        ...(ids === undefined ? {} : { id: { in: ids } }),
        ...(departmentId === undefined ? {} : { departmentId }),
        ...(grade === undefined ? {} : { grade }),
        ...(employmentStatus === undefined ? {} : { employmentStatus }),
        active,
      },
    });

    const filtered = rows.filter((teacher) =>
      matches(
        q,
        teacher.lastName,
        teacher.firstName,
        teacher.staffNumber,
        teacher.institutionalEmail,
        teacher.domains,
        teacher.id,
      ),
    );
    const ordered =
      ids !== undefined && !reader.has('sort')
        ? orderByIds(filtered, ids)
        : sortItems(
            filtered,
            sort.replace(/^-/, ''),
            sort.startsWith('-') ? -1 : 1,
          );

    return paginate(ordered.map(mapTeacher), page, pageSize);
  }

  async get(teacherId: string): Promise<Teacher> {
    assertPattern(teacherId, CORE_DATA_ID_PATTERNS.teacher, 'path.teacherId');
    const row = await this.prisma.teacher.findUnique({ where: { id: teacherId } });
    if (row === null) {
      notFound(teacherId);
    }
    return mapTeacher(row);
  }
}

@Controller('teachers')
export class TeachersController {
  constructor(private readonly service: TeachersService) {}

  @Roles(...ALL_ROLES)
  @Get()
  list(@Query() query: Record<string, string | string[] | undefined>): Promise<TeacherPage> {
    return this.service.list(toSearchParams(query));
  }

  @Roles(...ALL_ROLES)
  @Get(':teacherId')
  get(@Param('teacherId') teacherId: string): Promise<Teacher> {
    return this.service.get(teacherId);
  }
}

@Module({
  controllers: [TeachersController],
  providers: [TeachersService],
})
export class TeachersModule {}
