import {
  Controller,
  Get,
  Headers,
  HttpCode,
  Injectable,
  Module,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { CurrentUser, Roles, type AuthenticatedUser } from '@estin/identity-auth';
import type { FieldError, FieldRule } from '@estin/shell-errors';
import { assertPattern, invalid, invalidFields, notFound } from '../common/errors.js';
import { nextImportJobId, nextStudentId } from '../common/ids.js';
import { QueryReader, toSearchParams, unique } from '../common/query.js';
import { Prisma, type ImportJob } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { EnrollmentWrite, StudentWrite } from '../students/student-rules.js';
import type { CsvError } from './csv.js';
import { parseCsv } from './csv.js';
import {
  IMPORT_HEADERS,
  IMPORT_JOB_PATTERN,
  IMPORT_MODES,
  IMPORT_REQUIRED_HEADERS,
  MAX_IMPORT_BYTES,
  MAX_IMPORT_ROWS,
  parseImportRow,
  type ImportModeValue,
  type ImportReport,
  type ImportRowDraft,
  type ImportRowError,
} from './import-rules.js';

interface CsvRequest {
  readonly rawBody?: Buffer;
  readonly body?: unknown;
}

interface RowState {
  readonly draft: ImportRowDraft;
  readonly errors: ImportRowError[];
  existingId?: string;
}

interface ImportOptions {
  readonly dryRun: boolean;
  readonly mode: ImportModeValue;
  readonly fileName: string;
}

const FILE_ERROR_CODES = new Set([
  'FILE_EMPTY',
  'HEADER_MISSING',
  'HEADER_NOT_ALLOWED',
  'CSV_INVALID',
]);

function isFileError(error: CsvError): boolean {
  return FILE_ERROR_CODES.has(error.code);
}

function csvErrorToField(error: CsvError): FieldError {
  let rule: FieldRule = 'FORMAT';
  if (error.code === 'HEADER_MISSING') {
    rule = 'REQUIRED';
  } else if (error.code === 'HEADER_NOT_ALLOWED') {
    rule = 'NOT_ALLOWED';
  }
  return {
    path: error.column === '' ? 'file' : `file.${error.column}`,
    rule,
    message: error.message,
  };
}

function asJson(value: readonly ImportRowError[]): Prisma.InputJsonValue {
  return value as unknown as Prisma.InputJsonValue;
}

function reportFromJob(job: ImportJob): ImportReport {
  return {
    id: job.id,
    fileName: job.fileName,
    dryRun: job.dryRun,
    mode: job.mode,
    status: job.status,
    totalRows: job.totalRows,
    createdRows: job.createdRows,
    updatedRows: job.updatedRows,
    skippedRows: job.skippedRows,
    errorCount: job.errorCount,
    errors: job.errors as unknown as ImportRowError[],
    createdAt: job.createdAt.toISOString(),
    finishedAt: job.finishedAt?.toISOString() ?? null,
  };
}

@Injectable()
export class ImportsService {
  constructor(private readonly prisma: PrismaService) {}

  async importStudents(
    request: CsvRequest,
    contentType: string | undefined,
    search: URLSearchParams,
    user: AuthenticatedUser,
  ): Promise<ImportReport> {
    const reader = new QueryReader(search, ['dryRun', 'mode', 'fileName']);
    const options: ImportOptions = {
      dryRun: reader.bool('dryRun', true) ?? true,
      mode: reader.enum('mode', IMPORT_MODES) ?? 'partial',
      fileName: reader.string('fileName', { maxLength: 255 }) ?? 'students.csv',
    };

    const mediaType = (contentType ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
    if (mediaType !== 'text/csv') {
      invalid('contentType', 'NOT_ALLOWED', 'Le corps doit être au format text/csv.');
    }

    const body = this.readBody(request);
    const parsed = parseCsv(body, {
      requiredHeaders: IMPORT_REQUIRED_HEADERS,
      allowedHeaders: IMPORT_HEADERS,
    });

    const fileErrors = parsed.errors.filter(isFileError);
    if (fileErrors.length > 0) {
      invalidFields(fileErrors.map(csvErrorToField));
    }

    const parserRowErrors = parsed.errors.filter((error) => !isFileError(error));
    if (parsed.rows.length > MAX_IMPORT_ROWS) {
      invalid(
        'file',
        'MAX_LENGTH',
        `Le fichier ne peut pas dépasser ${MAX_IMPORT_ROWS} lignes de données.`,
      );
    }
    if (parsed.rows.length === 0 && parserRowErrors.length === 0) {
      invalid('file', 'REQUIRED', 'Le fichier ne contient aucune ligne de données.');
    }

    const job = await this.createJob(options, user);
    const states: RowState[] = parsed.rows.map((row) => {
      const draft = parseImportRow(row);
      return { draft, errors: [...draft.errors] };
    });

    this.addDuplicateErrors(states);
    await this.assertReferences(states);

    const countBeforeApply = this.countRows(states);
    let status: 'completed' | 'failed' = 'completed';
    let createdRows = countBeforeApply.created;
    let updatedRows = countBeforeApply.updated;

    if (options.dryRun) {
      createdRows = countBeforeApply.created;
      updatedRows = countBeforeApply.updated;
    } else if (options.mode === 'atomic') {
      if (this.hasErrors(states, parserRowErrors)) {
        status = 'failed';
        createdRows = 0;
        updatedRows = 0;
      } else {
        try {
          await this.prisma.$transaction(async (tx) => {
            for (const state of states) {
              await this.writeRow(tx, state);
            }
          });
        } catch (error) {
          status = 'failed';
          createdRows = 0;
          updatedRows = 0;
          const line = this.firstApplicableLine(states);
          const message = error instanceof Error ? error.message : 'Erreur inconnue.';
          parserRowErrors.push({
            line,
            column: '',
            code: 'UNEXPECTED',
            message: `L'import atomique a échoué : ${message}`,
          });
        }
      }
    } else {
      createdRows = 0;
      updatedRows = 0;
      const applicable = states.filter(
        (state) => state.errors.length === 0 && state.draft.input !== undefined,
      );
      const chunkSize = 100;
      for (let offset = 0; offset < applicable.length; offset += chunkSize) {
        const chunk = applicable.slice(offset, offset + chunkSize);
        try {
          await this.prisma.$transaction(async (tx) => {
            for (const state of chunk) {
              await this.writeRow(tx, state);
            }
          });
          for (const state of chunk) {
            if (state.existingId === undefined) {
              createdRows += 1;
            } else {
              updatedRows += 1;
            }
          }
        } catch {
          for (const state of chunk) {
            try {
              await this.prisma.$transaction(async (tx) => {
                await this.writeRow(tx, state);
              });
              if (state.existingId === undefined) {
                createdRows += 1;
              } else {
                updatedRows += 1;
              }
            } catch (error) {
              const message = error instanceof Error ? error.message : 'Erreur inconnue.';
              state.errors.push({
                line: state.draft.line,
                column: '',
                code: 'UNEXPECTED',
                message: `La ligne n'a pas pu être appliquée : ${message}`,
              });
            }
          }
        }
      }
    }

    const allErrors = this.allErrors(states, parserRowErrors);
    const totalRows = new Set([
      ...parsed.rows.map((row) => row.line),
      ...parserRowErrors.map((error) => error.line),
    ]).size;
    const skippedRows = new Set(allErrors.map((error) => error.line)).size;

    const updated = await this.prisma.importJob.update({
      where: { id: job.id },
      data: {
        status,
        totalRows,
        createdRows,
        updatedRows,
        skippedRows,
        errorCount: allErrors.length,
        errors: asJson(allErrors),
        finishedAt: new Date(),
      },
    });
    return reportFromJob(updated);
  }

  async get(importId: string): Promise<ImportReport> {
    assertPattern(importId, IMPORT_JOB_PATTERN, 'path.importId');
    const job = await this.prisma.importJob.findUnique({ where: { id: importId } });
    if (job === null) {
      notFound(importId);
    }
    return reportFromJob(job);
  }

  private readBody(request: CsvRequest): string {
    const raw = request.rawBody;
    const fallback = typeof request.body === 'string' ? Buffer.from(request.body, 'utf8') : undefined;
    const body = raw ?? fallback;
    if (body === undefined || body.length === 0) {
      invalid('file', 'REQUIRED', 'Le corps CSV est obligatoire.');
    }
    if (body.length > MAX_IMPORT_BYTES) {
      invalid('file', 'MAX_LENGTH', 'Le fichier ne peut pas dépasser 5 Mo.');
    }
    return body.toString('utf8');
  }

  private createJob(options: ImportOptions, user: AuthenticatedUser): Promise<ImportJob> {
    return this.prisma.$transaction(async (tx) => {
      const id = await nextImportJobId(tx);
      return tx.importJob.create({
        data: {
          id,
          fileName: options.fileName,
          dryRun: options.dryRun,
          mode: options.mode,
          status: 'pending',
          requestedBy: user.personId,
        },
      });
    });
  }

  private addDuplicateErrors(states: RowState[]): void {
    const registrations = new Map<string, number>();
    const emails = new Map<string, number>();
    for (const state of states) {
      const input = state.draft.input;
      if (input === undefined) {
        continue;
      }
      if (input.registrationNumber !== undefined) {
        const previous = registrations.get(input.registrationNumber);
        if (previous === undefined) {
          registrations.set(input.registrationNumber, state.draft.line);
        } else {
          state.errors.push({
            line: state.draft.line,
            column: 'registrationNumber',
            code: 'DUPLICATE_IN_FILE',
            message: `Ce matricule apparaît déjà à la ligne ${previous}.`,
          });
        }
      }
      if (input.institutionalEmail !== undefined) {
        const previous = emails.get(input.institutionalEmail);
        if (previous === undefined) {
          emails.set(input.institutionalEmail, state.draft.line);
        } else {
          state.errors.push({
            line: state.draft.line,
            column: 'institutionalEmail',
            code: 'DUPLICATE_IN_FILE',
            message: `Cette adresse apparaît déjà à la ligne ${previous}.`,
          });
        }
      }
    }
  }

  private async assertReferences(states: RowState[]): Promise<void> {
    const inputs = states
      .map((state) => state.draft.input)
      .filter(
        (input): input is StudentWrite & { enrollment: EnrollmentWrite } =>
          input !== undefined && input.enrollment !== undefined,
      );
    const academicYearIds = unique(
      inputs.map((input) => input.enrollment.academicYearId).filter((id) => id !== ''),
    );
    const cohortIds = unique(
      inputs.map((input) => input.enrollment.cohortId).filter((id) => id !== ''),
    );
    const groupIds = unique(
      inputs.map((input) => input.enrollment.groupId).filter((id) => id !== ''),
    );

    const [years, cohorts, groups] = await Promise.all([
      this.prisma.academicYear.findMany({
        where: { id: { in: academicYearIds } },
        select: { id: true },
      }),
      this.prisma.cohort.findMany({
        where: { id: { in: cohortIds } },
        select: { id: true, academicYearId: true },
      }),
      this.prisma.group.findMany({
        where: { id: { in: groupIds } },
        select: { id: true, cohortId: true },
      }),
    ]);
    const yearIds = new Set(years.map((year) => year.id));
    const cohortById = new Map(cohorts.map((cohort) => [cohort.id, cohort]));
    const groupById = new Map(groups.map((group) => [group.id, group]));

    const registrations = unique(
      inputs
        .map((input) => input.registrationNumber ?? '')
        .filter((registration) => registration !== ''),
    );
    const emails = unique(
      inputs
        .map((input) => input.institutionalEmail ?? '')
        .filter((email) => email !== ''),
    );
    const existingStudents =
      registrations.length === 0 && emails.length === 0
        ? []
        : await this.prisma.student.findMany({
            where: {
              OR: [
                { registrationNumber: { in: registrations } },
                { institutionalEmail: { in: emails } },
              ],
            },
            select: { id: true, registrationNumber: true, institutionalEmail: true },
          });
    const byRegistration = new Map(
      existingStudents.map((student) => [student.registrationNumber, student]),
    );
    const byEmail = new Map(existingStudents.map((student) => [student.institutionalEmail, student]));

    for (const state of states) {
      const input = state.draft.input;
      if (input === undefined || input.enrollment === undefined) {
        continue;
      }
      const enrollment = input.enrollment;
      if (!yearIds.has(enrollment.academicYearId)) {
        state.errors.push({
          line: state.draft.line,
          column: 'academicYearId',
          code: 'ACADEMIC_YEAR_NOT_FOUND',
          message: 'Année universitaire inconnue.',
        });
      }
      const cohort = cohortById.get(enrollment.cohortId);
      if (cohort === undefined) {
        state.errors.push({
          line: state.draft.line,
          column: 'cohortId',
          code: 'COHORT_NOT_FOUND',
          message: 'Promotion inconnue.',
        });
      } else if (cohort.academicYearId !== enrollment.academicYearId) {
        state.errors.push({
          line: state.draft.line,
          column: 'cohortId',
          code: 'COHORT_YEAR_MISMATCH',
          message: "La promotion n'appartient pas à cette année universitaire.",
        });
      }
      const group = groupById.get(enrollment.groupId);
      if (group === undefined) {
        state.errors.push({
          line: state.draft.line,
          column: 'groupId',
          code: 'GROUP_NOT_FOUND',
          message: 'Groupe inconnu.',
        });
      } else if (group.cohortId !== enrollment.cohortId) {
        state.errors.push({
          line: state.draft.line,
          column: 'groupId',
          code: 'GROUP_COHORT_MISMATCH',
          message: "Le groupe n'appartient pas à cette promotion.",
        });
      }

      if (input.registrationNumber === undefined) {
        continue;
      }
      const existing = byRegistration.get(input.registrationNumber);
      state.existingId = existing?.id;
      const emailOwner = byEmail.get(input.institutionalEmail ?? '');
      if (
        emailOwner !== undefined &&
        emailOwner.id !== existing?.id
      ) {
        state.errors.push({
          line: state.draft.line,
          column: 'institutionalEmail',
          code: 'EMAIL_CONFLICT',
          message: 'Cette adresse est déjà utilisée par un autre étudiant.',
        });
      }
      if (existing === undefined && emailOwner !== undefined) {
        state.existingId = undefined;
      }
    }
  }

  private countRows(states: RowState[]): { created: number; updated: number } {
    let created = 0;
    let updated = 0;
    for (const state of states) {
      if (state.errors.length > 0 || state.draft.input === undefined) {
        continue;
      }
      if (state.existingId === undefined) {
        created += 1;
      } else {
        updated += 1;
      }
    }
    return { created, updated };
  }

  private hasErrors(states: RowState[], parserErrors: readonly ImportRowError[]): boolean {
    return parserErrors.length > 0 || states.some((state) => state.errors.length > 0);
  }

  private firstApplicableLine(states: RowState[]): number {
    return states[0]?.draft.line ?? 1;
  }

  private allErrors(states: RowState[], parserErrors: readonly ImportRowError[]): ImportRowError[] {
    return [...states.flatMap((state) => state.errors), ...parserErrors];
  }

  private async writeRow(tx: Prisma.TransactionClient, state: RowState): Promise<void> {
    const input = state.draft.input;
    const enrollment = input?.enrollment;
    if (
      input === undefined ||
      enrollment === undefined ||
      input.registrationNumber === undefined ||
      input.lastName === undefined ||
      input.firstName === undefined ||
      input.sex === undefined ||
      input.birthDate === undefined ||
      input.birthPlace === undefined ||
      input.institutionalEmail === undefined ||
      input.entryYear === undefined
    ) {
      throw new Error('Ligne incomplète après validation.');
    }

    if (state.existingId === undefined) {
      const id = await nextStudentId(tx);
      await tx.student.create({
        data: {
          id,
          registrationNumber: input.registrationNumber,
          lastName: input.lastName,
          firstName: input.firstName,
          lastNameAr: input.lastNameAr ?? null,
          firstNameAr: input.firstNameAr ?? null,
          sex: input.sex,
          birthDate: input.birthDate,
          birthPlace: input.birthPlace,
          institutionalEmail: input.institutionalEmail,
          entryYear: input.entryYear,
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
      return;
    }

    await tx.student.update({
      where: { id: state.existingId },
      data: {
        registrationNumber: input.registrationNumber,
        lastName: input.lastName,
        firstName: input.firstName,
        lastNameAr: input.lastNameAr ?? null,
        firstNameAr: input.firstNameAr ?? null,
        sex: input.sex,
        birthDate: input.birthDate,
        birthPlace: input.birthPlace,
        institutionalEmail: input.institutionalEmail,
        entryYear: input.entryYear,
      },
    });
    await tx.enrollment.upsert({
      where: {
        studentId_academicYearId: {
          studentId: state.existingId,
          academicYearId: enrollment.academicYearId,
        },
      },
      create: {
        studentId: state.existingId,
        academicYearId: enrollment.academicYearId,
        cohortId: enrollment.cohortId,
        groupId: enrollment.groupId,
        status: enrollment.status,
      },
      update: {
        cohortId: enrollment.cohortId,
        groupId: enrollment.groupId,
        status: enrollment.status,
      },
    });
  }
}

@Controller('imports')
export class ImportsController {
  constructor(private readonly service: ImportsService) {}

  @Roles('administration')
  @Post('students')
  @HttpCode(200)
  async importStudents(
    @Req() request: CsvRequest,
    @Headers('content-type') contentType: string | undefined,
    @Query() query: Record<string, string | string[] | undefined>,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<{ data: ImportReport }> {
    const report = await this.service.importStudents(
      request,
      contentType,
      toSearchParams(query),
      user,
    );
    return { data: report };
  }

  @Roles('administration')
  @Get(':importId')
  async get(@Param('importId') importId: string): Promise<{ data: ImportReport }> {
    return { data: await this.service.get(importId) };
  }
}

@Module({
  controllers: [ImportsController],
  providers: [ImportsService],
})
export class ImportsModule {}
