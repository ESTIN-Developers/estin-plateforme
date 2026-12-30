import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { RequestCaller } from '../common/caller.decorator.js';
import { PfeIrisErrorCode, pfeIrisError } from '../common/errors.js';
import { PrismaService } from '../database/prisma.service.js';
import { ReferenceDataClient } from '../reference/reference-data.client.js';
import { isUuid } from '../subjects/subjects.types.js';
import {
  toTimeSlotResponse,
  toUnavailabilityResponse,
  type TeacherEligibilityInput,
  type TeacherEligibilityResponse,
  type TeacherUnavailabilityResponse,
  type TeacherUnavailabilityWriteInput,
  type TimeSlotListResponse,
  type TimeSlotResponse,
  type TimeSlotWriteInput,
} from './planning.types.js';

@Injectable()
export class PlanningService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly reference: ReferenceDataClient,
  ) {}

  private async ensureTeacherExists(token: string, teacherId: string): Promise<void> {
    const teacher = await this.reference.getTeacher(token, teacherId);
    if (!teacher) {
      throw pfeIrisError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        PfeIrisErrorCode.VALIDATION_FAILED,
        'La requête contient des champs invalides.',
        {
          fields: [
            {
              path: 'teacherId',
              rule: 'NOT_FOUND',
              message: 'Enseignant introuvable dans le référentiel P2.',
            },
          ],
        },
      );
    }
  }

  async listTimeSlots(page: number, pageSize: number): Promise<TimeSlotListResponse> {
    const skip = (page - 1) * pageSize;
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.timeSlot.count(),
      this.prisma.timeSlot.findMany({
        orderBy: { startsAt: 'asc' },
        skip,
        take: pageSize,
      }),
    ]);

    return {
      data: rows.map(toTimeSlotResponse),
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    };
  }

  async createTimeSlot(
    caller: RequestCaller,
    input: TimeSlotWriteInput,
  ): Promise<TimeSlotResponse> {
    const created = await this.prisma.$transaction(async (tx) => {
      const slot = await tx.timeSlot.create({
        data: {
          label: input.label,
          startsAt: input.startsAt,
          endsAt: input.endsAt,
          active: input.active,
        },
      });
      await this.audit.record(
        {
          actorId: caller.user.personId,
          action: 'time_slot.created',
          entity: 'time_slot',
          entityId: slot.id,
          details: {
            label: slot.label,
            startsAt: slot.startsAt.toISOString(),
            endsAt: slot.endsAt.toISOString(),
            active: slot.active,
          },
        },
        tx,
      );
      return slot;
    });
    return toTimeSlotResponse(created);
  }

  async updateTimeSlot(
    caller: RequestCaller,
    id: string,
    input: TimeSlotWriteInput,
  ): Promise<TimeSlotResponse> {
    if (!isUuid(id)) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        'Créneau introuvable.',
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.timeSlot.findUnique({ where: { id } });
      if (!existing) {
        throw pfeIrisError(
          HttpStatus.NOT_FOUND,
          PfeIrisErrorCode.RESOURCE_NOT_FOUND,
          'Créneau introuvable.',
        );
      }

      const slot = await tx.timeSlot.update({
        where: { id },
        data: {
          label: input.label,
          startsAt: input.startsAt,
          endsAt: input.endsAt,
          active: input.active,
        },
      });

      await this.audit.record(
        {
          actorId: caller.user.personId,
          action: 'time_slot.updated',
          entity: 'time_slot',
          entityId: slot.id,
          details: {
            label: slot.label,
            startsAt: slot.startsAt.toISOString(),
            endsAt: slot.endsAt.toISOString(),
            active: slot.active,
          },
        },
        tx,
      );
      return slot;
    });

    return toTimeSlotResponse(updated);
  }

  async listEligibilities(): Promise<{ data: TeacherEligibilityResponse[] }> {
    const rows = await this.prisma.teacherEligibility.findMany({
      orderBy: { teacherId: 'asc' },
    });
    return {
      data: rows.map((row) => ({ teacherId: row.teacherId, eligible: row.eligible })),
    };
  }

  async createEligibility(
    caller: RequestCaller,
    input: TeacherEligibilityInput,
  ): Promise<TeacherEligibilityResponse> {
    await this.ensureTeacherExists(caller.token, input.teacherId);

    const created = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.teacherEligibility.findUnique({
        where: { teacherId: input.teacherId },
      });
      if (existing) {
        throw pfeIrisError(
          HttpStatus.CONFLICT,
          PfeIrisErrorCode.INVALID_TRANSITION,
          "L'éligibilité de cet enseignant est déjà enregistrée.",
        );
      }

      const record = await tx.teacherEligibility.create({
        data: { teacherId: input.teacherId, eligible: input.eligible },
      });

      await this.audit.record(
        {
          actorId: caller.user.personId,
          action: 'teacher_eligibility.created',
          entity: 'teacher_eligibility',
          entityId: record.teacherId,
          details: { eligible: record.eligible },
        },
        tx,
      );

      return record;
    });

    return { teacherId: created.teacherId, eligible: created.eligible };
  }

  async upsertEligibility(
    caller: RequestCaller,
    teacherId: string,
    eligible: boolean,
  ): Promise<TeacherEligibilityResponse> {
    const trimmed = teacherId.trim();
    if (!trimmed) {
      throw pfeIrisError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        PfeIrisErrorCode.VALIDATION_FAILED,
        'La requête contient des champs invalides.',
        {
          fields: [
            {
              path: 'teacherId',
              rule: 'REQUIRED',
              message: "L'identifiant de l'enseignant est obligatoire.",
            },
          ],
        },
      );
    }

    await this.ensureTeacherExists(caller.token, trimmed);

    const saved = await this.prisma.$transaction(async (tx) => {
      const record = await tx.teacherEligibility.upsert({
        where: { teacherId: trimmed },
        create: { teacherId: trimmed, eligible },
        update: { eligible },
      });

      await this.audit.record(
        {
          actorId: caller.user.personId,
          action: 'teacher_eligibility.updated',
          entity: 'teacher_eligibility',
          entityId: record.teacherId,
          details: { eligible: record.eligible },
        },
        tx,
      );

      return record;
    });

    return { teacherId: saved.teacherId, eligible: saved.eligible };
  }

  async listUnavailabilities(
    teacherId?: string,
  ): Promise<{ data: TeacherUnavailabilityResponse[] }> {
    const trimmed = teacherId?.trim();
    const rows = await this.prisma.teacherUnavailability.findMany({
      where: trimmed ? { teacherId: trimmed } : undefined,
      orderBy: { startsAt: 'asc' },
    });
    return { data: rows.map(toUnavailabilityResponse) };
  }

  async createUnavailability(
    caller: RequestCaller,
    input: TeacherUnavailabilityWriteInput,
  ): Promise<TeacherUnavailabilityResponse> {
    await this.ensureTeacherExists(caller.token, input.teacherId);

    const created = await this.prisma.$transaction(async (tx) => {
      const record = await tx.teacherUnavailability.create({
        data: {
          teacherId: input.teacherId,
          startsAt: input.startsAt,
          endsAt: input.endsAt,
          reason: input.reason,
        },
      });

      await this.audit.record(
        {
          actorId: caller.user.personId,
          action: 'teacher_unavailability.created',
          entity: 'teacher_unavailability',
          entityId: record.id,
          details: {
            teacherId: record.teacherId,
            startsAt: record.startsAt.toISOString(),
            endsAt: record.endsAt.toISOString(),
          },
        },
        tx,
      );

      return record;
    });

    return toUnavailabilityResponse(created);
  }

  async updateUnavailability(
    caller: RequestCaller,
    id: string,
    input: TeacherUnavailabilityWriteInput,
  ): Promise<TeacherUnavailabilityResponse> {
    if (!isUuid(id)) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        'Indisponibilité introuvable.',
      );
    }

    await this.ensureTeacherExists(caller.token, input.teacherId);

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.teacherUnavailability.findUnique({ where: { id } });
      if (!existing) {
        throw pfeIrisError(
          HttpStatus.NOT_FOUND,
          PfeIrisErrorCode.RESOURCE_NOT_FOUND,
          'Indisponibilité introuvable.',
        );
      }

      const record = await tx.teacherUnavailability.update({
        where: { id },
        data: {
          teacherId: input.teacherId,
          startsAt: input.startsAt,
          endsAt: input.endsAt,
          reason: input.reason,
        },
      });

      await this.audit.record(
        {
          actorId: caller.user.personId,
          action: 'teacher_unavailability.updated',
          entity: 'teacher_unavailability',
          entityId: record.id,
          details: {
            teacherId: record.teacherId,
            startsAt: record.startsAt.toISOString(),
            endsAt: record.endsAt.toISOString(),
          },
        },
        tx,
      );

      return record;
    });

    return toUnavailabilityResponse(updated);
  }
}
