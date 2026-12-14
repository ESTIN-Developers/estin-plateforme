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
  type Student,
  type StudentPage,
} from '@estin/core-data-contracts';
import { CurrentUser, Roles, type AuthenticatedUser } from '@estin/identity-auth';
import type { FieldError } from '@estin/shell-errors';
import {
  ALL_ROLES,
  assertStudentReadScope,
  projectStudent,
  STAFF_ROLES,
} from '../common/auth.js';
import { currentAcademicYearId } from '../common/current-year.js';
import {
  assertPattern,
  conflict,
  invalidFields,
  notFound,
} from '../common/errors.js';
import { nextStudentId } from '../common/ids.js';
import type { HeaderWriter } from '../common/http.js';
import { levelToPrisma, mapStudent } from '../common/mappers.js';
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

const LEVELS = ['1CP', '2CP', '1CS', '2CS', '3CS'] as const;
const STUDENT_STATUSES = ['enrolled', 'suspended', 'withdrawn', 'graduated'] as const;
const SEXES = ['F', 'M'] as const;
const SORTS = [
  'lastName',
  '-lastName',
  'registrationNumber',
  '-registrationNumber',
  'id',
  '-id',
] as const;

const STUDENT_FIELDS = [
  'registrationNumber',
  'lastName',
  'firstName',
  'lastNameAr',
  'firstNameAr',
  'sex',
  'birthDate',
  'birthPlace',
  'institutionalEmail',
  'entryYear',
  'enrollment',
] as const;
const ENROLLMENT_FIELDS = ['academicYearId', 'cohortId', 'groupId', 'status'] as const;

const REGISTRATION_NUMBER = {
  pattern: /^[0-9]{4}-[0-9]{4}$/,
  patternMessage: 'Le matricule doit être au format AAAA-NNNN.',
  maxLength: 9,
} as const;

type StudentStatusValue = (typeof STUDENT_STATUSES)[number];
type SexValue = (typeof SEXES)[number];

interface EnrollmentWrite {
  readonly academicYearId: string;
  readonly cohortId: string;
  readonly groupId: string;
  readonly status: StudentStatusValue;
}

interface StudentWrite {
  readonly registrationNumber?: string;
  readonly lastName?: string;
  readonly firstName?: string;
  readonly lastNameAr?: string;
  readonly firstNameAr?: string;
  readonly sex?: SexValue;
  readonly birthDate?: Date;
  readonly birthPlace?: string;
  readonly institutionalEmail?: string;
  readonly entryYear?: number;
  readonly enrollment?: EnrollmentWrite;
}

/** Lit une inscription imbriquée et reporte ses erreurs sur le lecteur parent. */
function readEnrollment(
  reader: PayloadReader,
  required: boolean,
): EnrollmentWrite | undefined {
  const sub = reader.object('enrollment', ENROLLMENT_FIELDS, required);
  if (sub === undefined) {
    return undefined;
  }
  const enrollment: EnrollmentWrite = {
    academicYearId: sub.requiredString('academicYearId', {
      pattern: CORE_DATA_ID_PATTERNS.academicYear,
      patternMessage: "L'identifiant d'année universitaire est invalide.",
    }),
    cohortId: sub.requiredString('cohortId', {
      pattern: CORE_DATA_ID_PATTERNS.cohort,
      patternMessage: "L'identifiant de promotion est invalide.",
    }),
    groupId: sub.requiredString('groupId', {
      pattern: CORE_DATA_ID_PATTERNS.group,
      patternMessage: "L'identifiant de groupe est invalide.",
    }),
    status: sub.requiredEnum('status', STUDENT_STATUSES),
  };
  reader.absorb(sub);
  return enrollment;
}

/** Valide la syntaxe du corps ; les contrôles croisés `entryYear`/matricule suivent en service. */
function parseStudentBody(body: unknown, mode: 'create' | 'update'): StudentWrite {
  const create = mode === 'create';
  const reader = new PayloadReader(body, STUDENT_FIELDS);

  const registrationNumber = create
    ? reader.requiredString('registrationNumber', REGISTRATION_NUMBER)
    : reader.optionalString('registrationNumber', REGISTRATION_NUMBER);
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
  const birthDate = create
    ? reader.date('birthDate', { required: true })
    : reader.date('birthDate');
  const birthPlace = create
    ? reader.requiredString('birthPlace', { maxLength: 100 })
    : reader.optionalString('birthPlace', { maxLength: 100 });
  const institutionalEmail = create
    ? reader.requiredString('institutionalEmail', { email: true, maxLength: 254 })
    : reader.optionalString('institutionalEmail', { email: true, maxLength: 254 });
  const entryYear = reader.integer('entryYear', {
    required: create,
    min: 2000,
    max: 2100,
  });
  const enrollment = readEnrollment(reader, create);

  if (
    registrationNumber !== undefined &&
    registrationNumber.length === 9 &&
    entryYear !== undefined &&
    registrationNumber.slice(0, 4) !== String(entryYear)
  ) {
    reader.fail(
      'entryYear',
      'FORMAT',
      "L'année d'entrée doit correspondre aux 4 premiers chiffres du matricule.",
    );
  }

  if (!create) {
    reader.requireNonEmpty();
  }
  reader.finish();

  return {
    ...(registrationNumber === undefined || registrationNumber === ''
      ? {}
      : { registrationNumber }),
    ...(lastName === undefined || lastName === '' ? {} : { lastName }),
    ...(firstName === undefined || firstName === '' ? {} : { firstName }),
    ...(lastNameAr === undefined ? {} : { lastNameAr }),
    ...(firstNameAr === undefined ? {} : { firstNameAr }),
    ...(sex === undefined ? {} : { sex }),
    ...(birthDate === undefined ? {} : { birthDate }),
    ...(birthPlace === undefined || birthPlace === '' ? {} : { birthPlace }),
    ...(institutionalEmail === undefined ? {} : { institutionalEmail }),
    ...(entryYear === undefined ? {} : { entryYear }),
    ...(enrollment === undefined ? {} : { enrollment }),
  };
}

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

  /** Crée l'identité et son inscription annuelle dans une seule transaction. */
  async create(body: unknown, user: AuthenticatedUser): Promise<Student> {
    const input = parseStudentBody(body, 'create');
    if (
      input.registrationNumber === undefined ||
      input.lastName === undefined ||
      input.firstName === undefined ||
      input.sex === undefined ||
      input.birthDate === undefined ||
      input.birthPlace === undefined ||
      input.institutionalEmail === undefined ||
      input.entryYear === undefined ||
      input.enrollment === undefined
    ) {
      throw new Error('Corps de création incomplet après validation.');
    }
    const enrollment = input.enrollment;
    const registrationNumber = input.registrationNumber;
    const lastName = input.lastName;
    const firstName = input.firstName;
    const sex = input.sex;
    const birthDate = input.birthDate;
    const birthPlace = input.birthPlace;
    const institutionalEmail = input.institutionalEmail;
    const entryYear = input.entryYear;

    await this.assertEnrollmentReferences(enrollment);
    await this.assertRegistrationNumberAvailable(registrationNumber);
    await this.assertEmailAvailable(institutionalEmail);

    let studentId: string;
    try {
      studentId = await this.prisma.$transaction(async (tx) => {
        const id = await nextStudentId(tx);
        await tx.student.create({
          data: {
            id,
            registrationNumber,
            lastName,
            firstName,
            ...(input.lastNameAr === undefined ? {} : { lastNameAr: input.lastNameAr }),
            ...(input.firstNameAr === undefined ? {} : { firstNameAr: input.firstNameAr }),
            sex,
            birthDate,
            birthPlace,
            institutionalEmail,
            entryYear,
          },
        });
        await tx.enrollment.create({
          data: {
            studentId: id,
            academicYearId: enrollment.academicYearId,
            cohortId: enrollment.cohortId,
            groupId: enrollment.groupId,
            status: enrollment.status,
          },
        });
        return id;
      });
    } catch (error) {
      return this.rethrowStudentConflict(error, input);
    }

    return this.get(studentId, user);
  }

  /** Modification partielle ; `enrollment` crée ou met à jour l'inscription de l'année indiquée. */
  async update(
    studentId: string,
    body: unknown,
    user: AuthenticatedUser,
  ): Promise<Student> {
    assertPattern(studentId, CORE_DATA_ID_PATTERNS.student, 'path.studentId');
    const input = parseStudentBody(body, 'update');

    const existing = await this.prisma.student.findUnique({ where: { id: studentId } });
    if (existing === null) {
      notFound(studentId);
    }

    const registrationNumber = input.registrationNumber ?? existing.registrationNumber;
    const entryYear = input.entryYear ?? existing.entryYear;
    if (registrationNumber.slice(0, 4) !== String(entryYear)) {
      invalidFields([
        {
          path: 'entryYear',
          rule: 'FORMAT',
          message:
            "L'année d'entrée doit correspondre aux 4 premiers chiffres du matricule.",
        },
      ]);
    }

    if (input.enrollment !== undefined) {
      await this.assertEnrollmentReferences(input.enrollment);
    }
    if (input.registrationNumber !== undefined) {
      await this.assertRegistrationNumberAvailable(input.registrationNumber, studentId);
    }
    if (input.institutionalEmail !== undefined) {
      await this.assertEmailAvailable(input.institutionalEmail, studentId);
    }

    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.student.update({
          where: { id: studentId },
          data: {
            ...(input.registrationNumber === undefined
              ? {}
              : { registrationNumber: input.registrationNumber }),
            ...(input.lastName === undefined ? {} : { lastName: input.lastName }),
            ...(input.firstName === undefined ? {} : { firstName: input.firstName }),
            ...(input.lastNameAr === undefined ? {} : { lastNameAr: input.lastNameAr }),
            ...(input.firstNameAr === undefined ? {} : { firstNameAr: input.firstNameAr }),
            ...(input.sex === undefined ? {} : { sex: input.sex }),
            ...(input.birthDate === undefined ? {} : { birthDate: input.birthDate }),
            ...(input.birthPlace === undefined ? {} : { birthPlace: input.birthPlace }),
            ...(input.institutionalEmail === undefined
              ? {}
              : { institutionalEmail: input.institutionalEmail }),
            ...(input.entryYear === undefined ? {} : { entryYear: input.entryYear }),
          },
        });
        if (input.enrollment !== undefined) {
          await tx.enrollment.upsert({
            where: {
              studentId_academicYearId: {
                studentId,
                academicYearId: input.enrollment.academicYearId,
              },
            },
            create: {
              studentId,
              academicYearId: input.enrollment.academicYearId,
              cohortId: input.enrollment.cohortId,
              groupId: input.enrollment.groupId,
              status: input.enrollment.status,
            },
            update: {
              cohortId: input.enrollment.cohortId,
              groupId: input.enrollment.groupId,
              status: input.enrollment.status,
            },
          });
        }
      });
    } catch (error) {
      return this.rethrowStudentConflict(error, input);
    }

    return this.get(studentId, user);
  }

  /**
   * Vérifie que l'année, la promotion et le groupe existent et s'emboîtent. Toutes les erreurs
   * sont renvoyées en une fois (`422`, `detail.fields[]`) plutôt qu'une par requête.
   */
  private async assertEnrollmentReferences(enrollment: EnrollmentWrite): Promise<void> {
    const [year, cohort, group] = await Promise.all([
      this.prisma.academicYear.findUnique({
        where: { id: enrollment.academicYearId },
        select: { id: true },
      }),
      this.prisma.cohort.findUnique({
        where: { id: enrollment.cohortId },
        select: { id: true, academicYearId: true },
      }),
      this.prisma.group.findUnique({
        where: { id: enrollment.groupId },
        select: { id: true, cohortId: true },
      }),
    ]);

    const fields: FieldError[] = [];
    if (year === null) {
      fields.push({
        path: 'enrollment.academicYearId',
        rule: 'NOT_ALLOWED',
        message: 'Année universitaire inconnue.',
      });
    }
    if (cohort === null) {
      fields.push({
        path: 'enrollment.cohortId',
        rule: 'NOT_ALLOWED',
        message: 'Promotion inconnue.',
      });
    } else if (year !== null && cohort.academicYearId !== enrollment.academicYearId) {
      fields.push({
        path: 'enrollment.cohortId',
        rule: 'NOT_ALLOWED',
        message: "La promotion n'appartient pas à cette année universitaire.",
      });
    }
    if (group === null) {
      fields.push({
        path: 'enrollment.groupId',
        rule: 'NOT_ALLOWED',
        message: 'Groupe inconnu.',
      });
    } else if (cohort !== null && group.cohortId !== enrollment.cohortId) {
      fields.push({
        path: 'enrollment.groupId',
        rule: 'NOT_ALLOWED',
        message: "Le groupe n'appartient pas à cette promotion.",
      });
    }
    if (fields.length > 0) {
      invalidFields(fields);
    }
  }

  private async assertRegistrationNumberAvailable(
    registrationNumber: string,
    exceptId?: string,
  ): Promise<void> {
    const existing = await this.prisma.student.findUnique({
      where: { registrationNumber },
      select: { id: true },
    });
    if (existing !== null && existing.id !== exceptId) {
      conflict(
        'student',
        'registrationNumber',
        registrationNumber,
        'Un étudiant avec ce matricule existe déjà.',
      );
    }
  }

  private async assertEmailAvailable(
    institutionalEmail: string,
    exceptId?: string,
  ): Promise<void> {
    const existing = await this.prisma.student.findUnique({
      where: { institutionalEmail },
      select: { id: true },
    });
    if (existing !== null && existing.id !== exceptId) {
      conflict(
        'student',
        'institutionalEmail',
        institutionalEmail,
        'Un étudiant avec cette adresse électronique existe déjà.',
      );
    }
  }

  /** Course entre la pré-vérification et l'insertion : la contrainte unique tranche en dernier. */
  private rethrowStudentConflict(error: unknown, input: StudentWrite): never {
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
          'student',
          'institutionalEmail',
          input.institutionalEmail,
          'Un étudiant avec cette adresse électronique existe déjà.',
        );
      }
      if (input.registrationNumber !== undefined) {
        conflict(
          'student',
          'registrationNumber',
          input.registrationNumber,
          'Un étudiant avec ce matricule existe déjà.',
        );
      }
    }
    throw error;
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

  @Roles('administration')
  @Post()
  async create(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) response: HeaderWriter,
  ): Promise<Student> {
    const created = await this.service.create(body, user);
    response.header('Location', `${CORE_DATA_API_PREFIX}/students/${created.id}`);
    return created;
  }

  @Roles(...ALL_ROLES)
  @Get(':studentId')
  get(
    @Param('studentId') studentId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<Student> {
    return this.service.get(studentId, user);
  }

  @Roles('administration')
  @Patch(':studentId')
  update(
    @Param('studentId') studentId: string,
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<Student> {
    return this.service.update(studentId, body, user);
  }
}

@Module({
  controllers: [StudentsController],
  providers: [StudentsService],
})
export class StudentsModule {}
