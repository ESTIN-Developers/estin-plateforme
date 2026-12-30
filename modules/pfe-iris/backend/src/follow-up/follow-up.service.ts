import { HttpStatus, Injectable } from '@nestjs/common';
import type { Student } from '@estin/core-data-contracts';
import { toApplicationResponse } from '../applications/applications.types.js';
import { toAssignmentResponse } from '../assignments/assignments.types.js';
import type { RequestCaller } from '../common/caller.decorator.js';
import { loadConfig } from '../common/config.js';
import { PfeIrisErrorCode, pfeIrisError } from '../common/errors.js';
import { PrismaService } from '../database/prisma.service.js';
import { ReferenceDataClient } from '../reference/reference-data.client.js';
import type {
  StudentAnomaly,
  StudentSummaryResponse,
  UnassignedStudentItem,
  UnassignedStudentsQuery,
  UnassignedStudentsResponse,
} from './follow-up.types.js';

const MAX_REFERENCE_PAGES = 20;

@Injectable()
export class FollowUpService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reference: ReferenceDataClient,
  ) {}

  private async loadAllFinalYearStudents(
    caller: RequestCaller,
    academicYearId: string,
    query: UnassignedStudentsQuery,
  ): Promise<Student[]> {
    const level = loadConfig().studentLevel;
    const collected: Student[] = [];
    for (let page = 1; page <= MAX_REFERENCE_PAGES; page += 1) {
      const response = await this.reference.listStudents(caller.token, {
        level,
        academicYearId,
        departmentId: query.departmentId,
        q: query.q,
        page,
        pageSize: 100,
      });
      collected.push(...response.data);
      if (page >= response.pagination.totalPages || response.data.length === 0) break;
    }
    return collected;
  }

  async listUnassignedStudents(
    caller: RequestCaller,
    query: UnassignedStudentsQuery,
  ): Promise<UnassignedStudentsResponse> {
    const academicYearId =
      query.academicYearId ?? (await this.reference.getCurrentAcademicYear(caller.token)).id;

    const [students, activeAssignments] = await Promise.all([
      this.loadAllFinalYearStudents(caller, academicYearId, query),
      this.prisma.assignment.findMany({
        where: { academicYearId, status: 'active' },
        select: { studentId: true },
      }),
    ]);

    const assignedSet = new Set(activeAssignments.map((a) => a.studentId));
    const unassigned = students.filter(
      (student) => student.status === 'enrolled' && !assignedSet.has(student.id),
    );

    const total = unassigned.length;
    const totalPages = Math.max(1, Math.ceil(total / query.pageSize));
    const start = (query.page - 1) * query.pageSize;
    const slice = unassigned.slice(start, start + query.pageSize);

    const studentIds = slice.map((s) => s.id);
    const counts = new Map<string, { pending: number; accepted: number }>();
    if (studentIds.length > 0) {
      const applications = await this.prisma.application.findMany({
        where: {
          studentId: { in: studentIds },
          status: { in: ['pending', 'accepted'] },
          subject: { academicYearId },
        },
        select: { studentId: true, status: true },
      });
      for (const app of applications) {
        const entry = counts.get(app.studentId) ?? { pending: 0, accepted: 0 };
        if (app.status === 'pending') entry.pending += 1;
        if (app.status === 'accepted') entry.accepted += 1;
        counts.set(app.studentId, entry);
      }
    }

    const data: UnassignedStudentItem[] = slice.map((student) => {
      const c = counts.get(student.id) ?? { pending: 0, accepted: 0 };
      return {
        studentId: student.id,
        firstName: student.firstName,
        lastName: student.lastName,
        level: student.level,
        departmentId: student.departmentId,
        pendingApplications: c.pending,
        acceptedApplications: c.accepted,
      };
    });

    return {
      data,
      pagination: { page: query.page, pageSize: query.pageSize, total, totalPages },
    };
  }

  async getStudentSummary(
    caller: RequestCaller,
    studentId: string,
  ): Promise<StudentSummaryResponse> {
    const trimmedId = studentId.trim();
    const student = await this.reference.getStudent(caller.token, trimmedId);
    if (!student) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        'Étudiant introuvable.',
      );
    }

    const currentYear = await this.reference.getCurrentAcademicYear(caller.token);
    const [applications, activeAssignment] = await Promise.all([
      this.prisma.application.findMany({
        where: { studentId: trimmedId },
        include: {
          subject: { select: { id: true, academicYearId: true, status: true, capacity: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.assignment.findFirst({
        where: { studentId: trimmedId, academicYearId: currentYear.id, status: 'active' },
        include: {
          subject: { select: { id: true, title: true, status: true, capacity: true } },
        },
      }),
    ]);

    const anomalies: StudentAnomaly[] = [];

    if (student.status !== 'enrolled') {
      anomalies.push({
        code: 'INACTIVE_STUDENT',
        message: `Le statut de l’étudiant dans le référentiel est « ${student.status} ».`,
      });
    }

    if (activeAssignment) {
      const otherAccepted = applications.filter(
        (app) =>
          app.status === 'accepted' &&
          app.subject.academicYearId === activeAssignment.academicYearId &&
          app.subjectId !== activeAssignment.subjectId,
      );
      if (otherAccepted.length > 0) {
        anomalies.push({
          code: 'ACCEPTED_APPLICATION_WHILE_ASSIGNED',
          message:
            'L’étudiant possède au moins une autre candidature acceptée alors qu’il est déjà affecté.',
        });
      }

      if (activeAssignment.subject.status === 'closed') {
        anomalies.push({
          code: 'ASSIGNMENT_ON_CLOSED_SUBJECT',
          message: `L’affectation active porte sur un sujet clôturé (« ${activeAssignment.subject.title} »).`,
        });
      }

      if (activeAssignment.subject.capacity !== null) {
        const activeCount = await this.prisma.assignment.count({
          where: { subjectId: activeAssignment.subjectId, status: 'active' },
        });
        if (activeCount > activeAssignment.subject.capacity) {
          anomalies.push({
            code: 'CAPACITY_EXCEEDED',
            message: `La capacité du sujet (${activeAssignment.subject.capacity}) est dépassée (${activeCount} affectations actives).`,
          });
        }
      }
    }

    return {
      studentId: trimmedId,
      applications: applications.map(toApplicationResponse),
      assignment: activeAssignment ? toAssignmentResponse(activeAssignment) : null,
      anomalies,
    };
  }
}
