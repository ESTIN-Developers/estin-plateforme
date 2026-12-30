import { Injectable } from '@nestjs/common';
import { hasAnyRole } from '@estin/identity-auth';
import type { RequestCaller } from '../common/caller.decorator.js';
import { DOCUMENT_TYPES } from '../dossiers/dossiers.types.js';
import { PrismaService } from '../database/prisma.service.js';
import { ReferenceDataClient } from '../reference/reference-data.client.js';

export interface DashboardTodoItem {
  label: string;
  count: number;
  link: string;
}

export interface DashboardResponse {
  role: 'administration' | 'teacher' | 'department-head' | 'student';
  academicYearId: string;
  metrics: Record<string, number>;
  todo: DashboardTodoItem[];
}

function isCompleteDossier(
  documents: Array<{ type: string; versions: Array<{ id: string }> }>,
): boolean {
  const presentTypes = new Set(
    documents.filter((doc) => doc.versions.length > 0).map((doc) => doc.type),
  );
  return DOCUMENT_TYPES.every((type) => presentTypes.has(type));
}

@Injectable()
export class DashboardsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reference: ReferenceDataClient,
  ) {}

  async getMyDashboard(caller: RequestCaller): Promise<DashboardResponse> {
    const academicYear = await this.reference.getCurrentAcademicYear(caller.token);
    const academicYearId = academicYear.id;
    const personId = caller.user.personId;

    if (hasAnyRole(caller.user, 'administration')) {
      const [
        subjectsTotal,
        subjectsPendingReview,
        subjectsValidated,
        subjectsClosed,
        applicationsPending,
        assignments,
        defensesScheduled,
        defensesHeld,
        defensesReportSubmitted,
        unreadNotifications,
      ] = await this.prisma.$transaction([
        this.prisma.subject.count({ where: { academicYearId } }),
        this.prisma.subject.count({
          where: { academicYearId, status: { in: ['submitted', 'in_review'] } },
        }),
        this.prisma.subject.count({ where: { academicYearId, status: 'validated' } }),
        this.prisma.subject.count({ where: { academicYearId, status: 'closed' } }),
        this.prisma.application.count({
          where: { status: 'pending', subject: { academicYearId } },
        }),
        this.prisma.assignment.findMany({
          where: { academicYearId, status: 'active' },
          include: {
            documents: {
              include: { versions: { select: { id: true }, take: 1 } },
            },
          },
        }),
        this.prisma.defense.count({
          where: { status: 'scheduled', assignment: { academicYearId } },
        }),
        this.prisma.defense.count({
          where: { status: 'held', assignment: { academicYearId } },
        }),
        this.prisma.defense.count({
          where: { status: 'report_submitted', assignment: { academicYearId } },
        }),
        this.prisma.notification.count({ where: { recipientId: personId, readAt: null } }),
      ]);

      const completeDossiers = assignments.filter((a) => isCompleteDossier(a.documents)).length;
      const incompleteDossiers = assignments.length - completeDossiers;

      return {
        role: 'administration',
        academicYearId,
        metrics: {
          subjectsTotal,
          subjectsPendingReview,
          subjectsValidated,
          subjectsClosed,
          applicationsPending,
          activeAssignments: assignments.length,
          completeDossiers,
          incompleteDossiers,
          defensesScheduled,
          defensesHeld,
          defensesReportSubmitted,
          unreadNotifications,
        },
        todo: [
          { label: 'Sujets à examiner', count: subjectsPendingReview, link: '/pfe-iris/sujets' },
          { label: 'Dossiers incomplets', count: incompleteDossiers, link: '/pfe-iris/dossiers' },
          {
            label: 'Soutenances tenues sans rapport',
            count: defensesHeld,
            link: '/pfe-iris/soutenances',
          },
        ],
      };
    }

    if (hasAnyRole(caller.user, 'teacher', 'department-head')) {
      const role = hasAnyRole(caller.user, 'department-head') ? 'department-head' : 'teacher';
      const [
        mySubjects,
        mySubjectsToRevise,
        pendingApplications,
        assignments,
        juryDefenses,
        reportsToSubmit,
        unreadNotifications,
      ] = await this.prisma.$transaction([
        this.prisma.subject.count({ where: { supervisorId: personId, academicYearId } }),
        this.prisma.subject.count({
          where: { supervisorId: personId, academicYearId, status: 'to_revise' },
        }),
        this.prisma.application.count({
          where: { status: 'pending', subject: { supervisorId: personId, academicYearId } },
        }),
        this.prisma.assignment.findMany({
          where: { supervisorId: personId, academicYearId, status: 'active' },
          include: {
            documents: {
              where: { type: 'authorization' },
              include: { versions: { select: { id: true }, take: 1 } },
            },
          },
        }),
        this.prisma.defense.count({
          where: {
            status: { not: 'cancelled' },
            assignment: { academicYearId },
            jury: { some: { teacherId: personId } },
          },
        }),
        this.prisma.defense.count({
          where: {
            status: { in: ['scheduled', 'held'] },
            startsAt: { lte: new Date() },
            assignment: { academicYearId },
            jury: { some: { teacherId: personId, isPresident: true } },
          },
        }),
        this.prisma.notification.count({ where: { recipientId: personId, readAt: null } }),
      ]);

      const authorizationsPending = assignments.filter(
        (a) => !a.documents.some((d) => d.type === 'authorization' && d.versions.length > 0),
      ).length;

      return {
        role,
        academicYearId,
        metrics: {
          mySubjects,
          mySubjectsToRevise,
          pendingApplications,
          supervisedStudents: assignments.length,
          authorizationsPending,
          juryDefenses,
          reportsToSubmit,
          unreadNotifications,
        },
        todo: [
          {
            label: 'Sujets à corriger',
            count: mySubjectsToRevise,
            link: '/pfe-iris/sujets',
          },
          {
            label: 'Candidatures en attente',
            count: pendingApplications,
            link: '/pfe-iris/candidatures',
          },
          {
            label: 'Autorisations à déposer',
            count: authorizationsPending,
            link: '/pfe-iris/autorisations',
          },
          {
            label: 'Rapports de soutenance à déposer',
            count: reportsToSubmit,
            link: '/pfe-iris/soutenances',
          },
        ],
      };
    }

    const [activeApplications, assignment, unreadNotifications] = await this.prisma.$transaction([
      this.prisma.application.count({
        where: {
          studentId: personId,
          status: { in: ['pending', 'accepted'] },
          subject: { academicYearId },
        },
      }),
      this.prisma.assignment.findFirst({
        where: { studentId: personId, academicYearId, status: 'active' },
        include: {
          documents: {
            include: { versions: { select: { id: true }, take: 1 } },
          },
          defenses: {
            where: { status: { not: 'cancelled' } },
            select: { id: true, status: true },
            take: 1,
          },
        },
      }),
      this.prisma.notification.count({ where: { recipientId: personId, readAt: null } }),
    ]);

    const presentCount = assignment
      ? assignment.documents.filter((doc) => doc.versions.length > 0).length
      : 0;
    const missingCount = assignment ? Math.max(0, DOCUMENT_TYPES.length - presentCount) : 0;
    const hasDefense = Boolean(assignment && assignment.defenses.length > 0);

    return {
      role: 'student',
      academicYearId,
      metrics: {
        activeApplications,
        assigned: assignment ? 1 : 0,
        documentsDeposited: presentCount,
        documentsMissing: missingCount,
        defenseScheduled: hasDefense ? 1 : 0,
        unreadNotifications,
      },
      todo: assignment
        ? [
            {
              label: 'Documents manquants dans mon dossier',
              count: missingCount,
              link: `/pfe-iris/dossiers/${assignment.id}`,
            },
          ]
        : [
            {
              label: 'Consulter le catalogue des sujets',
              count: 0,
              link: '/pfe-iris/sujets',
            },
          ],
    };
  }
}
