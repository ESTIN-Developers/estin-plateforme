import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { ErrorCode } from '@estin/shell-errors';
import { ApiException } from '@estin/shell-nest';
import type { LoanStatus, Prisma } from '../generated/prisma/client.js';
import { LitanPrismaService } from '../database/litan-prisma.service.js';
import { AuditService } from '../common/audit.service.js';
import type { LitanActor } from '../common/litan-access.service.js';
import { litanException, notFound, parseOrThrow } from '../common/errors.js';
import { ReferentielService } from '../referentiel/referentiel.service.js';

const createLoanSchema = z.object({
  equipmentId: z.string().trim().min(1, 'Le matériel est obligatoire.'),
  startDate: z.string().datetime().or(z.string().date()),
  endDate: z.string().datetime().or(z.string().date()),
});

const rejectLoanSchema = z.object({
  reason: z.string().trim().min(3, 'Un motif de refus est obligatoire.').max(500),
});

const returnLoanSchema = z.object({
  condition: z.enum(['GOOD', 'BROKEN']),
  note: z.string().trim().max(500).optional(),
});

@Injectable()
export class LoansService {
  constructor(
    private readonly prisma: LitanPrismaService,
    private readonly audit: AuditService,
    private readonly referentiel: ReferentielService,
  ) {}

  async list(actor: LitanActor, status?: string) {
    const where: Prisma.LoanWhereInput = {};
    if (status && ['PENDING', 'APPROVED', 'REJECTED', 'RETURNED', 'CANCELLED'].includes(status)) {
      where.status = status as LoanStatus;
    }

    if (actor.litanRole === 'TEAM_LEAD') {
      const teamMembers = actor.teamId
        ? await this.prisma.labMember.findMany({
            where: { teamId: actor.teamId },
            select: { personId: true },
          })
        : [];
      const ids = [...new Set([actor.personId, ...teamMembers.map((m) => m.personId)])];
      where.requesterPersonId = { in: ids };
    } else if (actor.litanRole !== 'ADMIN') {
      where.requesterPersonId = actor.personId;
    }

    const loans = await this.prisma.loan.findMany({
      where,
      include: {
        equipment: { select: { id: true, reference: true, designation: true, status: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    const personIds = [
      ...loans.map((l) => l.requesterPersonId),
      ...loans.map((l) => l.validatedByPersonId),
    ].filter((v): v is string => Boolean(v));
    const persons = await this.referentiel.resolvePersons(personIds);

    return loans.map((l) => ({
      ...l,
      requester: persons.get(l.requesterPersonId) ?? null,
      validatedBy: l.validatedByPersonId ? (persons.get(l.validatedByPersonId) ?? null) : null,
    }));
  }

  async create(input: unknown, actor: LitanActor) {
    const data = parseOrThrow(createLoanSchema, input);
    const startDate = new Date(data.startDate);
    const endDate = new Date(data.endDate);
    if (
      Number.isNaN(startDate.getTime()) ||
      Number.isNaN(endDate.getTime()) ||
      endDate <= startDate
    ) {
      throw litanException(
        422,
        'INVALID_LOAN_DATES',
        'La date de fin doit être strictement postérieure à la date de début.',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const eq = await tx.equipment.findUnique({ where: { id: data.equipmentId } });
      if (!eq || eq.isArchived) throw notFound('Equipment', data.equipmentId);
      if (eq.status === 'ASSIGNED' || eq.status === 'BROKEN' || eq.status === 'MAINTENANCE') {
        throw litanException(
          409,
          'EQUIPMENT_UNAVAILABLE',
          "Ce matériel n'est pas disponible à l'emprunt.",
        );
      }

      const overlap = await tx.loan.findFirst({
        where: {
          equipmentId: eq.id,
          status: { in: ['PENDING', 'APPROVED'] },
          startDate: { lt: endDate },
          endDate: { gt: startDate },
        },
      });
      if (overlap) {
        throw litanException(
          409,
          'LOAN_OVERLAP',
          'Ce matériel est déjà réservé ou emprunté sur cette période.',
        );
      }

      const loan = await tx.loan.create({
        data: {
          equipmentId: eq.id,
          requesterPersonId: actor.personId,
          startDate,
          endDate,
          status: 'PENDING',
        },
        include: {
          equipment: { select: { id: true, reference: true, designation: true } },
        },
      });

      await this.audit.log(
        {
          actorPersonId: actor.personId,
          action: 'LOAN_REQUEST',
          entityType: 'Loan',
          entityId: loan.id,
          payload: {
            equipmentId: eq.id,
            startDate: startDate.toISOString(),
            endDate: endDate.toISOString(),
          },
        },
        tx,
      );

      return loan;
    });
  }

  private async ensureTeamScope(actor: LitanActor, requesterPersonId: string) {
    if (actor.litanRole === 'ADMIN') return;
    if (!actor.teamId) {
      throw ApiException.fromCatalogue(ErrorCode.AUTH_FORBIDDEN, {
        reason: "Aucune équipe associée au responsable d'équipe.",
      });
    }
    const requester = await this.prisma.labMember.findUnique({
      where: { personId: requesterPersonId },
      select: { teamId: true },
    });
    if (requester?.teamId !== actor.teamId) {
      throw ApiException.fromCatalogue(ErrorCode.AUTH_FORBIDDEN, {
        reason: "Cet emprunt n'appartient pas à votre équipe.",
      });
    }
  }

  async approve(id: string, actor: LitanActor) {
    const loan = await this.prisma.loan.findUnique({ where: { id }, include: { equipment: true } });
    if (!loan) throw notFound('Loan', id);
    await this.ensureTeamScope(actor, loan.requesterPersonId);
    if (loan.status !== 'PENDING') {
      throw litanException(409, 'LOAN_NOT_PENDING', "Cette demande n'est plus en attente.");
    }

    return this.prisma.$transaction(async (tx) => {
      const conflict = await tx.loan.findFirst({
        where: {
          id: { not: loan.id },
          equipmentId: loan.equipmentId,
          status: 'APPROVED',
          startDate: { lt: loan.endDate },
          endDate: { gt: loan.startDate },
        },
      });
      if (conflict) {
        throw litanException(
          409,
          'LOAN_OVERLAP',
          'Un autre emprunt validé chevauche cette période.',
        );
      }

      const now = new Date();
      const updated = await tx.loan.update({
        where: { id },
        data: {
          status: 'APPROVED',
          validatedByPersonId: actor.personId,
          validatedAt: now,
        },
      });

      await tx.equipment.update({
        where: { id: loan.equipmentId },
        data: { status: 'LOANED', currentPersonId: loan.requesterPersonId },
      });

      await this.audit.log(
        {
          actorPersonId: actor.personId,
          action: 'LOAN_APPROVE',
          entityType: 'Loan',
          entityId: id,
          payload: { equipmentId: loan.equipmentId, requesterPersonId: loan.requesterPersonId },
        },
        tx,
      );

      return updated;
    });
  }

  async reject(id: string, input: unknown, actor: LitanActor) {
    const data = parseOrThrow(rejectLoanSchema, input);
    const loan = await this.prisma.loan.findUnique({ where: { id } });
    if (!loan) throw notFound('Loan', id);
    await this.ensureTeamScope(actor, loan.requesterPersonId);
    if (loan.status !== 'PENDING') {
      throw litanException(409, 'LOAN_NOT_PENDING', "Cette demande n'est plus en attente.");
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.loan.update({
        where: { id },
        data: {
          status: 'REJECTED',
          rejectReason: data.reason,
          validatedByPersonId: actor.personId,
          validatedAt: new Date(),
        },
      });
      await this.audit.log(
        {
          actorPersonId: actor.personId,
          action: 'LOAN_REJECT',
          entityType: 'Loan',
          entityId: id,
          payload: { reason: data.reason },
        },
        tx,
      );
      return updated;
    });
  }

  async returnLoan(id: string, input: unknown, actor: LitanActor) {
    const data = parseOrThrow(returnLoanSchema, input);
    const loan = await this.prisma.loan.findUnique({ where: { id } });
    if (!loan) throw notFound('Loan', id);
    await this.ensureTeamScope(actor, loan.requesterPersonId);
    if (loan.status !== 'APPROVED') {
      throw litanException(409, 'LOAN_NOT_ACTIVE', 'Seul un emprunt validé peut être retourné.');
    }

    return this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const updated = await tx.loan.update({
        where: { id },
        data: {
          status: 'RETURNED',
          returnedAt: now,
          returnCondition: data.condition,
        },
      });

      const nextStatus = data.condition === 'BROKEN' ? 'BROKEN' : 'AVAILABLE';
      await tx.equipment.update({
        where: { id: loan.equipmentId },
        data: { status: nextStatus, currentPersonId: null },
      });

      if (data.condition === 'BROKEN') {
        await tx.intervention.create({
          data: {
            equipmentId: loan.equipmentId,
            type: 'CORRECTIVE',
            status: 'OPEN',
            date: now,
            description: data.note ?? 'Matériel retourné en panne suite à un emprunt.',
            reportedByPersonId: actor.personId,
          },
        });
      }

      await this.audit.log(
        {
          actorPersonId: actor.personId,
          action: 'LOAN_RETURN',
          entityType: 'Loan',
          entityId: id,
          payload: { condition: data.condition, nextStatus },
        },
        tx,
      );

      return updated;
    });
  }
}
