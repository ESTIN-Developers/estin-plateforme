import {
  Body,
  Controller,
  Get,
  Injectable,
  Module,
  Param,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import {
  CORE_DATA_API_PREFIX,
  CORE_DATA_ID_PATTERNS,
  type Teacher,
  type TeacherPage,
} from '@estin/core-data-contracts';
import { Roles } from '@estin/identity-auth';
import { ALL_ROLES } from '../common/auth.js';
import {
  assertPattern,
  conflict,
  invalidFields,
  notFound,
} from '../common/errors.js';
import type { HeaderWriter } from '../common/http.js';
import { nextTeacherId } from '../common/ids.js';
import { mapTeacher, titleToPrisma } from '../common/mappers.js';
import {
  matches,
  orderByIds,
  paginate,
  QueryReader,
  sortItems,
  toSearchParams,
} from '../common/query.js';
import { PayloadReader } from '../common/validation.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

const GRADES = ['PR', 'MCA', 'MCB', 'MAA', 'MAB'] as const;
const EMPLOYMENT_STATUSES = ['permanent', 'adjunct'] as const;
const TITLES = ['Pr', 'Dr', 'M.', 'Mme'] as const;
const SEXES = ['F', 'M'] as const;
const SORTS = ['lastName', '-lastName', 'id', '-id'] as const;

const TEACHER_FIELDS = [
  'staffNumber',
  'title',
  'lastName',
  'firstName',
  'lastNameAr',
  'firstNameAr',
  'sex',
  'institutionalEmail',
  'departmentId',
  'grade',
  'employmentStatus',
  'domains',
  'active',
] as const;

const STAFF_NUMBER = {
  pattern: /^ENS-[0-9]{4}$/,
  patternMessage: 'Le matricule enseignant doit être au format ENS-NNNN.',
  maxLength: 8,
} as const;

type GradeValue = (typeof GRADES)[number];
type EmploymentStatusValue = (typeof EMPLOYMENT_STATUSES)[number];
type TitleValue = (typeof TITLES)[number];
type SexValue = (typeof SEXES)[number];

interface TeacherWrite {
  readonly staffNumber?: string;
  readonly title?: TitleValue;
  readonly lastName?: string;
  readonly firstName?: string;
  readonly lastNameAr?: string;
  readonly firstNameAr?: string;
  readonly sex?: SexValue;
  readonly institutionalEmail?: string;
  readonly departmentId?: string;
  readonly grade?: GradeValue;
  readonly employmentStatus?: EmploymentStatusValue;
  readonly domains?: string[];
  readonly active?: boolean;
}

/** Valide la syntaxe du corps ; l'existence du département est vérifiée en service. */
function parseTeacherBody(body: unknown, mode: 'create' | 'update'): TeacherWrite {
  const create = mode === 'create';
  const reader = new PayloadReader(body, TEACHER_FIELDS);

  const staffNumber = create
    ? reader.requiredString('staffNumber', STAFF_NUMBER)
    : reader.optionalString('staffNumber', STAFF_NUMBER);
  const title = create
    ? reader.requiredEnum('title', TITLES)
    : reader.optionalEnum('title', TITLES);
  const lastName = create
    ? reader.requiredString('lastName', { maxLength: 100 })
    : reader.optionalString('lastName', { maxLength: 100 });
  const firstName = create
    ? reader.requiredString('firstName', { maxLength: 100 })
    : reader.optionalString('firstName', { maxLength: 100 });
  const lastNameAr = reader.optionalString('lastNameAr', { maxLength: 100 });
  const firstNameAr = reader.optionalString('firstNameAr', { maxLength: 100 });
  const sex = create
    ? reader.requiredEnum('sex', SEXES)
    : reader.optionalEnum('sex', SEXES);
  const institutionalEmail = create
    ? reader.requiredString('institutionalEmail', { email: true, maxLength: 254 })
    : reader.optionalString('institutionalEmail', { email: true, maxLength: 254 });
  const departmentId = create
    ? reader.requiredString('departmentId', {
        pattern: CORE_DATA_ID_PATTERNS.department,
        patternMessage: "L'identifiant de département est invalide.",
      })
    : reader.optionalString('departmentId', {
        pattern: CORE_DATA_ID_PATTERNS.department,
        patternMessage: "L'identifiant de département est invalide.",
      });
  const grade = create
    ? reader.requiredEnum('grade', GRADES)
    : reader.optionalEnum('grade', GRADES);
  const employmentStatus = create
    ? reader.requiredEnum('employmentStatus', EMPLOYMENT_STATUSES)
    : reader.optionalEnum('employmentStatus', EMPLOYMENT_STATUSES);
  const domains = create
    ? reader.stringArray('domains', {
        required: true,
        maxItems: 20,
        itemMaxLength: 100,
      })
    : reader.stringArray('domains', { maxItems: 20, itemMaxLength: 100 });
  const active = create ? (reader.boolean('active') ?? true) : reader.boolean('active');

  if (!create) {
    reader.requireNonEmpty();
  }
  reader.finish();

  return {
    ...(staffNumber === undefined || staffNumber === '' ? {} : { staffNumber }),
    ...(title === undefined ? {} : { title }),
    ...(lastName === undefined || lastName === '' ? {} : { lastName }),
    ...(firstName === undefined || firstName === '' ? {} : { firstName }),
    ...(lastNameAr === undefined ? {} : { lastNameAr }),
    ...(firstNameAr === undefined ? {} : { firstNameAr }),
    ...(sex === undefined ? {} : { sex }),
    ...(institutionalEmail === undefined ? {} : { institutionalEmail }),
    ...(departmentId === undefined || departmentId === '' ? {} : { departmentId }),
    ...(grade === undefined ? {} : { grade }),
    ...(employmentStatus === undefined ? {} : { employmentStatus }),
    ...(domains === undefined ? {} : { domains }),
    ...(active === undefined ? {} : { active }),
  };
}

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

  async create(body: unknown): Promise<Teacher> {
    const input = parseTeacherBody(body, 'create');
    if (
      input.staffNumber === undefined ||
      input.title === undefined ||
      input.lastName === undefined ||
      input.firstName === undefined ||
      input.sex === undefined ||
      input.institutionalEmail === undefined ||
      input.departmentId === undefined ||
      input.grade === undefined ||
      input.employmentStatus === undefined ||
      input.domains === undefined
    ) {
      throw new Error('Corps de création incomplet après validation.');
    }
    const staffNumber = input.staffNumber;
    const title = input.title;
    const lastName = input.lastName;
    const firstName = input.firstName;
    const sex = input.sex;
    const institutionalEmail = input.institutionalEmail;
    const departmentId = input.departmentId;
    const grade = input.grade;
    const employmentStatus = input.employmentStatus;
    const domains = input.domains;

    await this.assertDepartmentExists(departmentId);
    await this.assertStaffNumberAvailable(staffNumber);
    await this.assertEmailAvailable(institutionalEmail);

    let teacherId: string;
    try {
      teacherId = await this.prisma.$transaction(async (tx) => {
        const id = await nextTeacherId(tx);
        await tx.teacher.create({
          data: {
            id,
            staffNumber,
            title: titleToPrisma(title),
            lastName,
            firstName,
            ...(input.lastNameAr === undefined ? {} : { lastNameAr: input.lastNameAr }),
            ...(input.firstNameAr === undefined ? {} : { firstNameAr: input.firstNameAr }),
            sex,
            institutionalEmail,
            departmentId,
            grade,
            employmentStatus,
            domains,
            active: input.active ?? true,
          },
        });
        return id;
      });
    } catch (error) {
      return this.rethrowTeacherConflict(error, input);
    }

    return this.get(teacherId);
  }

  async update(teacherId: string, body: unknown): Promise<Teacher> {
    assertPattern(teacherId, CORE_DATA_ID_PATTERNS.teacher, 'path.teacherId');
    const input = parseTeacherBody(body, 'update');

    const existing = await this.prisma.teacher.findUnique({ where: { id: teacherId } });
    if (existing === null) {
      notFound(teacherId);
    }

    if (input.departmentId !== undefined) {
      await this.assertDepartmentExists(input.departmentId);
    }
    if (input.staffNumber !== undefined) {
      await this.assertStaffNumberAvailable(input.staffNumber, teacherId);
    }
    if (input.institutionalEmail !== undefined) {
      await this.assertEmailAvailable(input.institutionalEmail, teacherId);
    }

    try {
      const data: Prisma.TeacherUncheckedUpdateInput = {
        ...(input.staffNumber === undefined ? {} : { staffNumber: input.staffNumber }),
        ...(input.title === undefined ? {} : { title: titleToPrisma(input.title) }),
        ...(input.lastName === undefined ? {} : { lastName: input.lastName }),
        ...(input.firstName === undefined ? {} : { firstName: input.firstName }),
        ...(input.lastNameAr === undefined ? {} : { lastNameAr: input.lastNameAr }),
        ...(input.firstNameAr === undefined ? {} : { firstNameAr: input.firstNameAr }),
        ...(input.sex === undefined ? {} : { sex: input.sex }),
        ...(input.institutionalEmail === undefined
          ? {}
          : { institutionalEmail: input.institutionalEmail }),
        ...(input.departmentId === undefined ? {} : { departmentId: input.departmentId }),
        ...(input.grade === undefined ? {} : { grade: input.grade }),
        ...(input.employmentStatus === undefined
          ? {}
          : { employmentStatus: input.employmentStatus }),
        ...(input.domains === undefined ? {} : { domains: input.domains }),
        ...(input.active === undefined ? {} : { active: input.active }),
      };
      await this.prisma.teacher.update({ where: { id: teacherId }, data });
    } catch (error) {
      return this.rethrowTeacherConflict(error, input);
    }

    return this.get(teacherId);
  }

  private async assertDepartmentExists(departmentId: string): Promise<void> {
    const department = await this.prisma.department.findUnique({
      where: { id: departmentId },
      select: { id: true },
    });
    if (department === null) {
      invalidFields([
        {
          path: 'departmentId',
          rule: 'NOT_ALLOWED',
          message: 'Département inconnu.',
        },
      ]);
    }
  }

  private async assertStaffNumberAvailable(
    staffNumber: string,
    exceptId?: string,
  ): Promise<void> {
    const existing = await this.prisma.teacher.findUnique({
      where: { staffNumber },
      select: { id: true },
    });
    if (existing !== null && existing.id !== exceptId) {
      conflict(
        'teacher',
        'staffNumber',
        staffNumber,
        'Un enseignant avec ce matricule existe déjà.',
      );
    }
  }

  private async assertEmailAvailable(
    institutionalEmail: string,
    exceptId?: string,
  ): Promise<void> {
    const existing = await this.prisma.teacher.findUnique({
      where: { institutionalEmail },
      select: { id: true },
    });
    if (existing !== null && existing.id !== exceptId) {
      conflict(
        'teacher',
        'institutionalEmail',
        institutionalEmail,
        'Un enseignant avec cette adresse électronique existe déjà.',
      );
    }
  }

  private rethrowTeacherConflict(error: unknown, input: TeacherWrite): never {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      const target = Array.isArray(error.meta?.target) ? error.meta.target : [];
      if (
        target.includes('institutional_email') &&
        input.institutionalEmail !== undefined
      ) {
        conflict(
          'teacher',
          'institutionalEmail',
          input.institutionalEmail,
          'Un enseignant avec cette adresse électronique existe déjà.',
        );
      }
      if (input.staffNumber !== undefined) {
        conflict(
          'teacher',
          'staffNumber',
          input.staffNumber,
          'Un enseignant avec ce matricule existe déjà.',
        );
      }
    }
    throw error;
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

  @Roles('administration')
  @Post()
  async create(
    @Body() body: unknown,
    @Res({ passthrough: true }) response: HeaderWriter,
  ): Promise<Teacher> {
    const created = await this.service.create(body);
    response.header('Location', `${CORE_DATA_API_PREFIX}/teachers/${created.id}`);
    return created;
  }

  @Roles(...ALL_ROLES)
  @Get(':teacherId')
  get(@Param('teacherId') teacherId: string): Promise<Teacher> {
    return this.service.get(teacherId);
  }

  @Roles('administration')
  @Patch(':teacherId')
  update(
    @Param('teacherId') teacherId: string,
    @Body() body: unknown,
  ): Promise<Teacher> {
    return this.service.update(teacherId, body);
  }
}

@Module({
  controllers: [TeachersController],
  providers: [TeachersService],
})
export class TeachersModule {}
