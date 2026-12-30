import { HttpStatus, Injectable } from '@nestjs/common';
import type { Student, Teacher } from '@estin/core-data-contracts';
import type { RequestCaller } from '../common/caller.decorator.js';
import { PfeIrisErrorCode, pfeIrisError } from '../common/errors.js';
import { PrismaService } from '../database/prisma.service.js';
import { DOCUMENT_TYPES } from '../dossiers/dossiers.types.js';
import { ReferenceDataClient } from '../reference/reference-data.client.js';
import { writePdf, writeXlsx, type ExportDataset } from './export-writers.js';
import {
  PDF_CONTENT_TYPE,
  XLSX_CONTENT_TYPE,
  type ExportFile,
  type ExportQuery,
  type ExportReportType,
} from './exports.types.js';

const MAX_REFERENCE_PAGES = 20;

const SUBJECT_STATUS_LABELS: Record<string, string> = {
  draft: 'Brouillon',
  submitted: 'Soumis',
  in_review: 'En cours d’examen',
  validated: 'Validé',
  to_revise: 'À modifier',
  rejected: 'Refusé',
  closed: 'Clôturé',
};

const ASSIGNMENT_STATUS_LABELS: Record<string, string> = {
  active: 'Active',
  cancelled: 'Annulée',
};

const DEFENSE_STATUS_LABELS: Record<string, string> = {
  scheduled: 'Programmée',
  held: 'Tenue',
  report_submitted: 'Rapport déposé',
  cancelled: 'Annulée',
};

const REPORT_LABELS: Record<ExportReportType, { title: string; sheetName: string }> = {
  assignments: { title: 'Export des affectations PFE', sheetName: 'Affectations' },
  subjects: { title: 'Export des sujets de PFE', sheetName: 'Sujets' },
  dossiers: { title: 'Export de complétude des dossiers PFE', sheetName: 'Dossiers' },
  defenses: { title: 'Export des soutenances PFE', sheetName: 'Soutenances' },
};

function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function formatDateAlgiers(date: Date, withTime = false): string {
  const options: Intl.DateTimeFormatOptions = {
    timeZone: 'Africa/Algiers',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  };
  return new Intl.DateTimeFormat('fr-FR', options).format(date);
}

function formatFileDate(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Algiers',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function displayStudent(student: Student | undefined, fallbackId: string): string {
  if (!student) return fallbackId;
  return `${student.lastName} ${student.firstName} (${student.id})`;
}

function displayTeacher(teacher: Teacher | undefined, fallbackId: string): string {
  if (!teacher) return fallbackId;
  return `${teacher.title} ${teacher.lastName} ${teacher.firstName} (${teacher.id})`;
}

@Injectable()
export class ExportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reference: ReferenceDataClient,
  ) {}

  private async loadStudentsMap(
    caller: RequestCaller,
    academicYearId: string,
  ): Promise<Map<string, Student>> {
    const map = new Map<string, Student>();
    for (let page = 1; page <= MAX_REFERENCE_PAGES; page += 1) {
      const response = await this.reference.listStudents(caller.token, {
        academicYearId,
        page,
        pageSize: 100,
      });
      for (const s of response.data) map.set(s.id, s);
      if (page >= response.pagination.totalPages || response.data.length === 0) break;
    }
    return map;
  }

  private async loadTeachersMap(caller: RequestCaller): Promise<Map<string, Teacher>> {
    const page = await this.reference.listTeachers(caller.token);
    return new Map(page.data.map((t) => [t.id, t]));
  }

  private async loadRoomsMap(caller: RequestCaller): Promise<Map<string, string>> {
    const page = await this.reference.listRooms(caller.token);
    return new Map(page.data.map((r) => [r.id, `${r.label} (${r.code})`]));
  }

  private buildSubtitle(academicYearId: string, query: ExportQuery): string {
    const filters: string[] = [`Année : ${academicYearId}`];
    if (query.status) filters.push(`Statut : ${query.status}`);
    if (query.departmentId) filters.push(`Département : ${query.departmentId}`);
    if (query.complete !== undefined) {
      filters.push(`Complétude : ${query.complete ? 'complets' : 'incomplets'}`);
    }
    if (query.q) filters.push(`Recherche : « ${query.q} »`);
    return `${filters.join(' | ')} — Généré le ${formatDateAlgiers(new Date(), true)}`;
  }

  private async buildDataset(
    caller: RequestCaller,
    reportType: ExportReportType,
    query: ExportQuery,
  ): Promise<ExportDataset> {
    const academicYearId =
      query.academicYearId ?? (await this.reference.getCurrentAcademicYear(caller.token)).id;
    const meta = REPORT_LABELS[reportType];
    const subtitle = this.buildSubtitle(academicYearId, query);
    const needle = query.q ? normalizeSearch(query.q) : undefined;

    if (reportType === 'subjects') {
      const teachers = await this.loadTeachersMap(caller);
      const rows = await this.prisma.subject.findMany({
        where: {
          academicYearId,
          ...(query.status ? { status: query.status } : {}),
        },
        include: {
          _count: { select: { assignments: { where: { status: 'active' } } } },
        },
        orderBy: { createdAt: 'desc' },
      });

      const filtered = rows.filter((subject) => {
        const teacher = teachers.get(subject.supervisorId);
        if (query.departmentId && teacher?.departmentId !== query.departmentId) return false;
        if (needle) {
          const hay = normalizeSearch(
            `${subject.title} ${subject.domain} ${subject.supervisorId} ${teacher ? `${teacher.firstName} ${teacher.lastName}` : ''}`,
          );
          if (!hay.includes(needle)) return false;
        }
        return true;
      });

      return {
        title: meta.title,
        subtitle,
        sheetName: meta.sheetName,
        columns: [
          { header: 'Titre du sujet', width: 34 },
          { header: 'Domaine', width: 18 },
          { header: 'Encadrant', width: 28 },
          { header: 'Statut', width: 18 },
          { header: 'Capacité', width: 10 },
          { header: 'Affectés', width: 10 },
        ],
        rows: filtered.map((s) => [
          s.title,
          s.domain,
          displayTeacher(teachers.get(s.supervisorId), s.supervisorId),
          SUBJECT_STATUS_LABELS[s.status] ?? s.status,
          s.capacity === null ? 'Non renseignée' : String(s.capacity),
          String(s._count.assignments),
        ]),
      };
    }

    if (reportType === 'assignments') {
      const [students, teachers, rows] = await Promise.all([
        this.loadStudentsMap(caller, academicYearId),
        this.loadTeachersMap(caller),
        this.prisma.assignment.findMany({
          where: {
            academicYearId,
            ...(query.status ? { status: query.status } : {}),
          },
          include: { subject: { select: { title: true, domain: true } } },
          orderBy: { createdAt: 'desc' },
        }),
      ]);

      const filtered = rows.filter((a) => {
        const student = students.get(a.studentId);
        const teacher = teachers.get(a.supervisorId);
        if (query.departmentId && student?.departmentId !== query.departmentId) return false;
        if (needle) {
          const hay = normalizeSearch(
            `${a.subject.title} ${a.subject.domain} ${a.studentId} ${student ? `${student.firstName} ${student.lastName}` : ''} ${a.supervisorId} ${teacher ? `${teacher.firstName} ${teacher.lastName}` : ''}`,
          );
          if (!hay.includes(needle)) return false;
        }
        return true;
      });

      return {
        title: meta.title,
        subtitle,
        sheetName: meta.sheetName,
        columns: [
          { header: 'Étudiant', width: 28 },
          { header: 'Sujet attribué', width: 34 },
          { header: 'Domaine', width: 18 },
          { header: 'Encadrant', width: 28 },
          { header: 'Statut', width: 14 },
          { header: 'Date', width: 14 },
        ],
        rows: filtered.map((a) => [
          displayStudent(students.get(a.studentId), a.studentId),
          a.subject.title,
          a.subject.domain,
          displayTeacher(teachers.get(a.supervisorId), a.supervisorId),
          ASSIGNMENT_STATUS_LABELS[a.status] ?? a.status,
          formatDateAlgiers(a.createdAt),
        ]),
      };
    }

    if (reportType === 'dossiers') {
      const [students, teachers, rows] = await Promise.all([
        this.loadStudentsMap(caller, academicYearId),
        this.loadTeachersMap(caller),
        this.prisma.assignment.findMany({
          where: { academicYearId, status: 'active' },
          include: {
            subject: { select: { title: true } },
            documents: { include: { versions: { select: { id: true }, take: 1 } } },
          },
          orderBy: { createdAt: 'desc' },
        }),
      ]);

      const entries = rows.map((a) => {
        const present = new Set(
          a.documents.filter((d) => d.versions.length > 0).map((d) => d.type),
        );
        const complete = DOCUMENT_TYPES.every((t) => present.has(t));
        return { a, present, complete };
      });

      const filtered = entries.filter(({ a, complete }) => {
        const student = students.get(a.studentId);
        const teacher = teachers.get(a.supervisorId);
        if (query.departmentId && student?.departmentId !== query.departmentId) return false;
        if (query.complete !== undefined && complete !== query.complete) return false;
        if (needle) {
          const hay = normalizeSearch(
            `${a.subject.title} ${a.studentId} ${student ? `${student.firstName} ${student.lastName}` : ''} ${a.supervisorId} ${teacher ? `${teacher.firstName} ${teacher.lastName}` : ''}`,
          );
          if (!hay.includes(needle)) return false;
        }
        return true;
      });

      return {
        title: meta.title,
        subtitle,
        sheetName: meta.sheetName,
        columns: [
          { header: 'Étudiant', width: 26 },
          { header: 'Sujet', width: 30 },
          { header: 'Encadrant', width: 24 },
          { header: 'Autorisation', width: 13 },
          { header: 'Mémoire', width: 12 },
          { header: 'Plagiat', width: 12 },
          { header: 'Complet', width: 11 },
        ],
        rows: filtered.map(({ a, present, complete }) => [
          displayStudent(students.get(a.studentId), a.studentId),
          a.subject.title,
          displayTeacher(teachers.get(a.supervisorId), a.supervisorId),
          present.has('authorization') ? 'Déposée' : 'Manquante',
          present.has('thesis') ? 'Déposé' : 'Manquant',
          present.has('plagiarism_report') ? 'Déposé' : 'Manquant',
          complete ? 'Oui' : 'Non',
        ]),
      };
    }

    // defenses
    const [students, teachers, rooms, rows] = await Promise.all([
      this.loadStudentsMap(caller, academicYearId),
      this.loadTeachersMap(caller),
      this.loadRoomsMap(caller),
      this.prisma.defense.findMany({
        where: {
          assignment: { academicYearId },
          ...(query.status ? { status: query.status } : {}),
        },
        include: {
          assignment: {
            select: {
              studentId: true,
              supervisorId: true,
              subject: { select: { title: true } },
            },
          },
          jury: { select: { teacherId: true, isPresident: true } },
        },
        orderBy: { startsAt: 'asc' },
      }),
    ]);

    const filtered = rows.filter((d) => {
      const student = students.get(d.assignment.studentId);
      const roomLabel = rooms.get(d.roomId) ?? d.roomId;
      if (query.departmentId && student?.departmentId !== query.departmentId) return false;
      if (needle) {
        const hay = normalizeSearch(
          `${d.assignment.subject.title} ${d.assignment.studentId} ${student ? `${student.firstName} ${student.lastName}` : ''} ${roomLabel} ${d.jury.map((m) => m.teacherId).join(' ')}`,
        );
        if (!hay.includes(needle)) return false;
      }
      return true;
    });

    return {
      title: meta.title,
      subtitle,
      sheetName: meta.sheetName,
      columns: [
        { header: 'Date et heure', width: 18 },
        { header: 'Salle', width: 18 },
        { header: 'Étudiant', width: 26 },
        { header: 'Sujet', width: 28 },
        { header: 'Jury', width: 26 },
        { header: 'Statut', width: 16 },
      ],
      rows: filtered.map((d) => [
        formatDateAlgiers(d.startsAt, true),
        rooms.get(d.roomId) ?? d.roomId,
        displayStudent(students.get(d.assignment.studentId), d.assignment.studentId),
        d.assignment.subject.title,
        d.jury
          .map(
            (m) =>
              `${displayTeacher(teachers.get(m.teacherId), m.teacherId)}${m.isPresident ? ' (Président)' : ''}`,
          )
          .join(', '),
        DEFENSE_STATUS_LABELS[d.status] ?? d.status,
      ]),
    };
  }

  async exportReport(
    caller: RequestCaller,
    reportType: ExportReportType,
    query: ExportQuery,
  ): Promise<ExportFile> {
    const dataset = await this.buildDataset(caller, reportType, query);
    if (dataset.rows.length === 0) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.EMPTY_EXPORT,
        'Aucune donnée ne correspond aux filtres sélectionnés. Aucun fichier n’a été généré.',
      );
    }

    const day = formatFileDate(new Date());
    const fileName = `pfe-iris_${reportType}_${day}.${query.format}`;
    if (query.format === 'xlsx') {
      const buffer = await writeXlsx(dataset);
      return { buffer, contentType: XLSX_CONTENT_TYPE, fileName };
    }

    const buffer = await writePdf(dataset);
    return { buffer, contentType: PDF_CONTENT_TYPE, fileName };
  }
}
