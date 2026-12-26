import {
  Body,
  Controller,
  Get,
  HttpCode,
  Injectable,
  Module,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { CORE_DATA_ID_PATTERNS } from '@estin/core-data-contracts';
import { CurrentUser, Roles, type AuthenticatedUser } from '@estin/identity-auth';
import { ApiException } from '@estin/shell-nest';
import { ErrorCode } from '@estin/shell-errors';
import { assertPattern, notFound } from '../common/errors.js';
import { nextImportJobId, nextStudentId } from '../common/ids.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { parseStudentsCsv } from './csv.js';

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_ROWS = 5000;
const STUDENT_STATUSES = ['enrolled', 'suspended', 'withdrawn', 'graduated'] as const;
const SEXES = ['F', 'M'] as const;

type ImportMode = 'partial' | 'atomic';
type ImportStatus = 'validated' | 'completed' | 'failed';

export interface ImportRowError {
  line: number;
  column?: string;
  code: string;
  message: string;
}

interface ImportReport {
  id: string;
  dryRun: boolean;
  mode: ImportMode;
  status: ImportStatus;
  fileName: string | null;
  totalRows: number;
  createdRows: number;
  updatedRows: number;
  skippedRows: number;
  errorCount: number;
  errors: ImportRowError[];
}

interface Candidate {
  line: number;
  registrationNumber: string;
  lastName: string;
  firstName: string;
  lastNameAr?: string;
  firstNameAr?: string;
  sex: (typeof SEXES)[number];
  birthDate: Date;
  birthPlace: string;
  institutionalEmail: string;
  entryYear: number;
  academicYearId: string;
  cohortId: string;
  groupId: string;
  status: (typeof STUDENT_STATUSES)[number];
}

function badRequest(message: string, detail?: Record<string, unknown>): never {
  throw ApiException.fromCatalogue(ErrorCode.VALIDATION_FAILED, detail, message);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function asTextBody(body: unknown): string {
  if (typeof body === 'string') return body;
  if (Buffer.isBuffer(body)) return body.toString('utf8');
  if (isPlainObject(body) && typeof body.csv === 'string') return body.csv;
  badRequest('Le corps de la requête doit contenir un CSV (Content-Type: text/csv).', {
    fields: [
      {
        path: 'contentType',
        rule: 'NOT_ALLOWED',
        message: 'Content-Type attendu : text/csv ou text/plain.',
      },
    ],
  });
}

function parseBoolean(value: unknown, name: string, def: boolean): boolean {
  if (value === undefined || value === null || value === '') return def;
  if (value === 'true' || value === true) return true;
  if (value === 'false' || value === false) return false;
  badRequest(`Le paramètre ${name} doit valoir true ou false.`, {
    fields: [
      { path: `query.${name}`, rule: 'TYPE', message: 'La valeur doit être true ou false.' },
    ],
  });
}

function parseMode(value: unknown): ImportMode {
  if (value === undefined || value === null || value === '' || value === 'partial')
    return 'partial';
  if (value === 'atomic') return 'atomic';
  badRequest('Le paramètre mode est invalide.', {
    fields: [
      { path: 'query.mode', rule: 'NOT_ALLOWED', message: 'Valeurs possibles : partial, atomic.' },
    ],
  });
}

function parseFileName(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') {
    badRequest('Le paramètre fileName est invalide.', {
      fields: [
        {
          path: 'query.fileName',
          rule: 'TYPE',
          message: 'Le nom de fichier doit être une chaîne.',
        },
      ],
    });
  }
  const name = value.trim();
  if (name.length === 0) return null;
  if (name.length > 255) {
    badRequest('Le paramètre fileName est trop long.', {
      fields: [
        {
          path: 'query.fileName',
          rule: 'MAX_LENGTH',
          message: 'Le nom de fichier doit contenir au plus 255 caractères.',
        },
      ],
    });
  }
  return name;
}

function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function parseDate(value: string): Date | null {
  const match = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  )
    return null;
  return date;
}

function pushError(
  errors: ImportRowError[],
  line: number,
  column: string,
  code: string,
  message: string,
): void {
  errors.push({ line, column, code, message });
}

@Injectable()
export class ImportsService {
  constructor(private readonly prisma: PrismaService) {}

  async importStudents(
    body: unknown,
    query: Record<string, unknown>,
    user: AuthenticatedUser,
  ): Promise<ImportReport> {
    const raw = asTextBody(body);
    const size = Buffer.byteLength(raw, 'utf8');
    if (size > MAX_BYTES) {
      badRequest('Le fichier CSV dépasse la taille maximale autorisée (5 Mo).', {
        fields: [{ path: 'file', rule: 'MAX_LENGTH', message: 'La taille maximale est de 5 Mo.' }],
      });
    }

    const dryRun = parseBoolean(query.dryRun, 'dryRun', false);
    const mode = parseMode(query.mode);
    const fileName = parseFileName(query.fileName);

    const parsed = parseStudentsCsv(raw);
    const errors: ImportRowError[] = parsed.errors.map((e) => ({
      line: e.line,
      ...(e.column ? { column: e.column } : {}),
      code: e.code,
      message: e.message,
    }));

    if (parsed.rows.length > MAX_ROWS) {
      badRequest(
        `Le fichier contient trop de lignes (${parsed.rows.length}). Maximum : ${MAX_ROWS}.`,
        {
          fields: [
            {
              path: 'file',
              rule: 'MAX_LENGTH',
              message: `Le fichier doit contenir au plus ${MAX_ROWS} lignes de données.`,
            },
          ],
        },
      );
    }

    // Erreurs structurelles (en-tête manquant / fichier vide / format global) : refus 422.
    const structuralErrors = errors.filter((e) => e.line <= 1);
    if (structuralErrors.length > 0 && parsed.rows.length === 0) {
      badRequest('Le fichier CSV est invalide.', {
        fields: structuralErrors.map((e) => ({
          path: e.column ? `header.${e.column}` : 'file',
          rule: e.code,
          message: e.message,
        })),
      });
    }

    const candidates: Candidate[] = [];
    const headerErrors = errors.filter((e) => e.line <= 1 && !e.message.includes('aucune ligne'));
    if (parsed.headers.length > 0 && headerErrors.length === 0) {
      const seenReg = new Map<string, number>();
      const seenEmail = new Map<string, number>();
      for (const row of parsed.rows) {
        const rowErrsBefore = errors.length;
        const get = (name: string) => (row.values[name] ?? '').trim();
        const reg = get('registrationNumber');
        const lastName = get('lastName');
        const firstName = get('firstName');
        const lastNameAr = get('lastNameAr');
        const firstNameAr = get('firstNameAr');
        const sex = get('sex');
        const birthDateRaw = get('birthDate');
        const birthPlace = get('birthPlace');
        const email = get('institutionalEmail').toLowerCase();
        const entryYearRaw = get('entryYear');
        const academicYearId = get('academicYearId');
        const cohortId = get('cohortId');
        const groupId = get('groupId');
        const status = get('status');

        const req = (name: string, value: string) => {
          if (value.length === 0)
            pushError(errors, row.line, name, 'REQUIRED', 'Ce champ est obligatoire.');
        };
        req('registrationNumber', reg);
        req('lastName', lastName);
        req('firstName', firstName);
        req('sex', sex);
        req('birthDate', birthDateRaw);
        req('birthPlace', birthPlace);
        req('institutionalEmail', email);
        req('entryYear', entryYearRaw);
        req('academicYearId', academicYearId);
        req('cohortId', cohortId);
        req('groupId', groupId);
        req('status', status);

        if (reg.length > 0 && !/^[0-9]{4}-[0-9]{4}$/.test(reg)) {
          pushError(
            errors,
            row.line,
            'registrationNumber',
            'FORMAT',
            'Le matricule doit être au format AAAA-NNNN.',
          );
        }
        let entryYear = Number.NaN;
        if (entryYearRaw.length > 0) {
          if (!/^[0-9]{4}$/.test(entryYearRaw)) {
            pushError(
              errors,
              row.line,
              'entryYear',
              'TYPE',
              "L'année d'entrée doit être un entier à 4 chiffres.",
            );
          } else {
            entryYear = Number(entryYearRaw);
            if (entryYear < 2000 || entryYear > 2100) {
              pushError(
                errors,
                row.line,
                'entryYear',
                'MINIMUM',
                "L'année d'entrée doit être comprise entre 2000 et 2100.",
              );
            }
          }
        }
        if (
          /^[0-9]{4}-[0-9]{4}$/.test(reg) &&
          Number.isInteger(entryYear) &&
          reg.slice(0, 4) !== String(entryYear)
        ) {
          pushError(
            errors,
            row.line,
            'entryYear',
            'FORMAT',
            "L'année d'entrée doit correspondre aux 4 premiers chiffres du matricule.",
          );
        }
        if (sex.length > 0 && !SEXES.includes(sex as (typeof SEXES)[number])) {
          pushError(errors, row.line, 'sex', 'NOT_ALLOWED', 'Valeurs possibles : F, M.');
        }
        let birthDate: Date | null = null;
        if (birthDateRaw.length > 0) {
          birthDate = parseDate(birthDateRaw);
          if (birthDate === null) {
            pushError(
              errors,
              row.line,
              'birthDate',
              'FORMAT',
              'La date doit être au format AAAA-MM-JJ et être valide.',
            );
          } else {
            const today = new Date();
            const todayUtc = new Date(
              Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()),
            );
            if (birthDate.getTime() > todayUtc.getTime())
              pushError(
                errors,
                row.line,
                'birthDate',
                'MAXIMUM',
                'La date ne peut pas être dans le futur.',
              );
            if (birthDate.getTime() < Date.UTC(1900, 0, 1))
              pushError(
                errors,
                row.line,
                'birthDate',
                'MINIMUM',
                'La date ne peut pas être antérieure à 1900.',
              );
          }
        }
        if (email.length > 0 && !isEmail(email)) {
          pushError(
            errors,
            row.line,
            'institutionalEmail',
            'FORMAT',
            'Adresse électronique invalide.',
          );
        }
        if (
          status.length > 0 &&
          !STUDENT_STATUSES.includes(status as (typeof STUDENT_STATUSES)[number])
        ) {
          pushError(
            errors,
            row.line,
            'status',
            'NOT_ALLOWED',
            'Valeurs possibles : enrolled, suspended, withdrawn, graduated.',
          );
        }
        if (academicYearId.length > 0 && !CORE_DATA_ID_PATTERNS.academicYear.test(academicYearId)) {
          pushError(
            errors,
            row.line,
            'academicYearId',
            'FORMAT',
            "L'identifiant d'année universitaire est invalide.",
          );
        }
        if (cohortId.length > 0 && !CORE_DATA_ID_PATTERNS.cohort.test(cohortId)) {
          pushError(
            errors,
            row.line,
            'cohortId',
            'FORMAT',
            "L'identifiant de promotion est invalide.",
          );
        }
        if (groupId.length > 0 && !CORE_DATA_ID_PATTERNS.group.test(groupId)) {
          pushError(errors, row.line, 'groupId', 'FORMAT', "L'identifiant de groupe est invalide.");
        }

        if (reg.length > 0) {
          const prev = seenReg.get(reg);
          if (prev !== undefined) {
            pushError(
              errors,
              row.line,
              'registrationNumber',
              'NOT_ALLOWED',
              `Matricule en doublon dans le fichier (déjà présent ligne ${prev}).`,
            );
          } else {
            seenReg.set(reg, row.line);
          }
        }
        if (email.length > 0) {
          const prev = seenEmail.get(email);
          if (prev !== undefined) {
            pushError(
              errors,
              row.line,
              'institutionalEmail',
              'NOT_ALLOWED',
              `Adresse électronique en doublon dans le fichier (déjà présente ligne ${prev}).`,
            );
          } else {
            seenEmail.set(email, row.line);
          }
        }

        if (errors.length === rowErrsBefore && birthDate !== null) {
          candidates.push({
            line: row.line,
            registrationNumber: reg,
            lastName,
            firstName,
            ...(lastNameAr.length > 0 ? { lastNameAr } : {}),
            ...(firstNameAr.length > 0 ? { firstNameAr } : {}),
            sex: sex as Candidate['sex'],
            birthDate,
            birthPlace,
            institutionalEmail: email,
            entryYear,
            academicYearId,
            cohortId,
            groupId,
            status: status as Candidate['status'],
          });
        }
      }
    }

    const validCandidateLines = new Set<number>();
    if (candidates.length > 0) {
      const yearIds = [...new Set(candidates.map((c) => c.academicYearId))];
      const cohortIds = [...new Set(candidates.map((c) => c.cohortId))];
      const groupIds = [...new Set(candidates.map((c) => c.groupId))];
      const regNos = [...new Set(candidates.map((c) => c.registrationNumber))];
      const emails = [...new Set(candidates.map((c) => c.institutionalEmail))];

      const [years, cohorts, groups, existingByReg, existingByEmail] = await Promise.all([
        this.prisma.academicYear.findMany({ where: { id: { in: yearIds } }, select: { id: true } }),
        this.prisma.cohort.findMany({
          where: { id: { in: cohortIds } },
          select: { id: true, academicYearId: true },
        }),
        this.prisma.group.findMany({
          where: { id: { in: groupIds } },
          select: { id: true, cohortId: true },
        }),
        this.prisma.student.findMany({
          where: { registrationNumber: { in: regNos } },
          select: { id: true, registrationNumber: true, institutionalEmail: true },
        }),
        this.prisma.student.findMany({
          where: { institutionalEmail: { in: emails } },
          select: { id: true, registrationNumber: true, institutionalEmail: true },
        }),
      ]);
      const yearSet = new Set(years.map((y) => y.id));
      const cohortMap = new Map(cohorts.map((c) => [c.id, c]));
      const groupMap = new Map(groups.map((g) => [g.id, g]));
      const byReg = new Map(existingByReg.map((s) => [s.registrationNumber, s]));
      const byEmail = new Map(existingByEmail.map((s) => [s.institutionalEmail, s]));

      for (const c of candidates) {
        const before = errors.length;
        if (!yearSet.has(c.academicYearId))
          pushError(
            errors,
            c.line,
            'academicYearId',
            'NOT_ALLOWED',
            'Année universitaire inconnue.',
          );
        const cohort = cohortMap.get(c.cohortId);
        if (!cohort) pushError(errors, c.line, 'cohortId', 'NOT_ALLOWED', 'Promotion inconnue.');
        else if (cohort.academicYearId !== c.academicYearId)
          pushError(
            errors,
            c.line,
            'cohortId',
            'NOT_ALLOWED',
            "La promotion n'appartient pas à cette année universitaire.",
          );
        const group = groupMap.get(c.groupId);
        if (!group) pushError(errors, c.line, 'groupId', 'NOT_ALLOWED', 'Groupe inconnu.');
        else if (group.cohortId !== c.cohortId)
          pushError(
            errors,
            c.line,
            'groupId',
            'NOT_ALLOWED',
            "Le groupe n'appartient pas à cette promotion.",
          );

        const existingReg = byReg.get(c.registrationNumber);
        const existingEmail = byEmail.get(c.institutionalEmail);
        if (existingEmail && (!existingReg || existingEmail.id !== existingReg.id)) {
          pushError(
            errors,
            c.line,
            'institutionalEmail',
            'NOT_ALLOWED',
            "L'adresse électronique est déjà utilisée par un autre étudiant.",
          );
        }
        // keep existingReg for upsert; email conflict with a different student is the only hard conflict.
        if (errors.length === before) validCandidateLines.add(c.line);
      }
    }

    const validCandidates = candidates.filter((c) => validCandidateLines.has(c.line));
    const totalRows = parsed.rows.length;
    const errorCount = errors.length;

    const applyRows =
      mode === 'atomic' ? (errorCount === 0 ? validCandidates : []) : validCandidates;
    const skippedRows = totalRows - applyRows.length;

    if (dryRun) {
      let createdRows = 0;
      let updatedRows = 0;
      if (applyRows.length > 0) {
        const regs = applyRows.map((c) => c.registrationNumber);
        const existing = await this.prisma.student.findMany({
          where: { registrationNumber: { in: regs } },
          select: { registrationNumber: true },
        });
        const existingSet = new Set(existing.map((s) => s.registrationNumber));
        for (const c of applyRows) {
          if (existingSet.has(c.registrationNumber)) updatedRows += 1;
          else createdRows += 1;
        }
      }
      return this.saveReport({
        dryRun,
        mode,
        status: 'validated',
        fileName,
        totalRows,
        createdRows,
        updatedRows,
        skippedRows,
        errorCount,
        errors,
        requestedBy: user.personId ?? null,
      });
    }

    if (mode === 'atomic' && errorCount > 0) {
      return this.saveReport({
        dryRun,
        mode,
        status: 'failed',
        fileName,
        totalRows,
        createdRows: 0,
        updatedRows: 0,
        skippedRows: totalRows,
        errorCount,
        errors,
        requestedBy: user.personId ?? null,
      });
    }

    if (applyRows.length === 0) {
      return this.saveReport({
        dryRun,
        mode,
        status: errorCount > 0 ? 'failed' : 'completed',
        fileName,
        totalRows,
        createdRows: 0,
        updatedRows: 0,
        skippedRows: totalRows,
        errorCount,
        errors,
        requestedBy: user.personId ?? null,
      });
    }

    try {
      const result = await this.prisma.$transaction(async (tx) => {
        let created = 0;
        let updated = 0;
        const regs = applyRows.map((c) => c.registrationNumber);
        const existing = await tx.student.findMany({
          where: { registrationNumber: { in: regs } },
          select: { id: true, registrationNumber: true },
        });
        const existingByReg = new Map(existing.map((s) => [s.registrationNumber, s]));
        for (const c of applyRows) {
          const found = existingByReg.get(c.registrationNumber);
          if (found) {
            await tx.student.update({
              where: { id: found.id },
              data: {
                lastName: c.lastName,
                firstName: c.firstName,
                lastNameAr: c.lastNameAr ?? null,
                firstNameAr: c.firstNameAr ?? null,
                sex: c.sex,
                birthDate: c.birthDate,
                birthPlace: c.birthPlace,
                institutionalEmail: c.institutionalEmail,
                entryYear: c.entryYear,
              },
            });
            await tx.enrollment.upsert({
              where: {
                studentId_academicYearId: { studentId: found.id, academicYearId: c.academicYearId },
              },
              create: {
                studentId: found.id,
                academicYearId: c.academicYearId,
                cohortId: c.cohortId,
                groupId: c.groupId,
                status: c.status,
              },
              update: { cohortId: c.cohortId, groupId: c.groupId, status: c.status },
            });
            updated += 1;
          } else {
            const id = await nextStudentId(tx);
            await tx.student.create({
              data: {
                id,
                registrationNumber: c.registrationNumber,
                lastName: c.lastName,
                firstName: c.firstName,
                lastNameAr: c.lastNameAr ?? null,
                firstNameAr: c.firstNameAr ?? null,
                sex: c.sex,
                birthDate: c.birthDate,
                birthPlace: c.birthPlace,
                institutionalEmail: c.institutionalEmail,
                entryYear: c.entryYear,
              },
            });
            await tx.enrollment.create({
              data: {
                studentId: id,
                academicYearId: c.academicYearId,
                cohortId: c.cohortId,
                groupId: c.groupId,
                status: c.status,
              },
            });
            existingByReg.set(c.registrationNumber, {
              id,
              registrationNumber: c.registrationNumber,
            });
            created += 1;
          }
        }
        return { created, updated };
      });
      return this.saveReport({
        dryRun,
        mode,
        status: 'completed',
        fileName,
        totalRows,
        createdRows: result.created,
        updatedRows: result.updated,
        skippedRows,
        errorCount,
        errors,
        requestedBy: user.personId ?? null,
      });
    } catch (error) {
      if (mode === 'atomic') {
        const msg = error instanceof Error ? error.message : "Erreur lors de l'import.";
        return this.saveReport({
          dryRun,
          mode,
          status: 'failed',
          fileName,
          totalRows,
          createdRows: 0,
          updatedRows: 0,
          skippedRows: totalRows,
          errorCount: errorCount + 1,
          errors: [...errors, { line: 0, code: 'NOT_ALLOWED', message: msg }],
          requestedBy: user.personId ?? null,
        });
      }
      throw error;
    }
  }

  async getImport(importId: string): Promise<ImportReport> {
    assertPattern(importId, /^imp-[0-9]{4}$/, 'path.importId');
    const row = await this.prisma.importJob.findUnique({ where: { id: importId } });
    if (row === null) notFound(importId);
    return this.toReport(row);
  }

  private async saveReport(input: {
    dryRun: boolean;
    mode: ImportMode;
    status: ImportStatus;
    fileName: string | null;
    totalRows: number;
    createdRows: number;
    updatedRows: number;
    skippedRows: number;
    errorCount: number;
    errors: ImportRowError[];
    requestedBy: string | null;
  }): Promise<ImportReport> {
    const created = await this.prisma.$transaction(async (tx) => {
      const id = await nextImportJobId(tx);
      return tx.importJob.create({
        data: {
          id,
          kind: 'students',
          fileName: input.fileName,
          dryRun: input.dryRun,
          mode: input.mode,
          status: input.status,
          totalRows: input.totalRows,
          createdRows: input.createdRows,
          updatedRows: input.updatedRows,
          skippedRows: input.skippedRows,
          errorCount: input.errorCount,
          errors: input.errors as unknown as Prisma.InputJsonValue,
          requestedBy: input.requestedBy,
          finishedAt: new Date(),
        },
      });
    });
    return this.toReport(created);
  }

  private toReport(row: {
    id: string;
    dryRun: boolean;
    mode: string;
    status: string;
    fileName: string | null;
    totalRows: number;
    createdRows: number;
    updatedRows: number;
    skippedRows: number;
    errorCount: number;
    errors: unknown;
  }): ImportReport {
    return {
      id: row.id,
      dryRun: row.dryRun,
      mode: row.mode as ImportMode,
      status: row.status as ImportStatus,
      fileName: row.fileName,
      totalRows: row.totalRows,
      createdRows: row.createdRows,
      updatedRows: row.updatedRows,
      skippedRows: row.skippedRows,
      errorCount: row.errorCount,
      errors: Array.isArray(row.errors) ? (row.errors as ImportRowError[]) : [],
    };
  }
}

@Controller('imports')
export class ImportsController {
  constructor(private readonly service: ImportsService) {}

  @Roles('administration')
  @Post('students')
  @HttpCode(200)
  async importStudents(
    @Body() body: unknown,
    @Query() query: Record<string, unknown>,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<{ data: ImportReport }> {
    const report = await this.service.importStudents(body, query, user);
    return { data: report };
  }

  @Roles('administration')
  @Get(':importId')
  async getImport(@Param('importId') importId: string): Promise<{ data: ImportReport }> {
    const report = await this.service.getImport(importId);
    return { data: report };
  }
}

@Module({
  controllers: [ImportsController],
  providers: [ImportsService],
})
export class ImportsModule {}
