import { Injectable } from '@nestjs/common';
import { academicYearOf } from '../common/academic-year.js';
import type { Caller } from '../common/caller.js';
import { Clock } from '../common/clock.js';
import { notFound, validationFailed } from '../common/errors.js';
import { PrismaService } from '../database/prisma.service.js';
import { UPLOADED_TYPES, missingDocuments } from '../documents/pfe-file.js';
import { ReferenceData } from '../reference/reference-data.js';
import { DEFENSE_INCLUDE, bookingOf } from './defense-record.js';
import {
  proposeSchedule,
  readProposal,
  type PlanFile,
  type Proposal,
  type ProposedDefense,
} from './proposal-rules.js';
import { UNKNOWN_SLOT, toSlotView, type SlotView } from './slot-rules.js';

export interface ProposalView {
  proposals: (Omit<ProposedDefense, 'slot'> & { slot: SlotView })[];
  unplaced: Proposal['unplaced'];
}

/** Les éléments demandés par leur identifiant ; 404 s'il n'en désigne aucun. */
function pick<T extends { id: string }>(items: T[], ids: string[], unknown: string): T[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  return ids.map((id) => {
    const item = byId.get(id);
    if (!item) throw notFound(unknown);
    return item;
  });
}

/** Proposition de planning (PFE-28) : ne fait que lire ; la programmation revérifie chaque ligne. */
@Injectable()
export class ProposalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reference: ReferenceData,
    private readonly clock: Clock,
  ) {}

  /**
   * Par défaut : les dossiers complets de l'année sans soutenance, toutes les plages libres à venir
   * et tous les enseignants en activité.
   */
  async propose(caller: Caller, body: unknown): Promise<ProposalView> {
    const request = readProposal(body);
    const pool = await this.examinerPool(caller, request.teacherIds);
    const now = this.clock.now();
    const year = academicYearOf(now);
    // Une même image de la base : les trois lectures concordent même si le planning change.
    const [assignments, slots, defenses] = await this.prisma.$transaction(
      [
        this.prisma.assignment.findMany({
          where: { status: 'active', subject: { academicYear: year } },
          include: { subject: true, defense: true, ...UPLOADED_TYPES },
        }),
        this.prisma.defenseSlot.findMany({ include: { defense: true } }),
        this.prisma.defense.findMany({ include: DEFENSE_INCLUDE }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );

    const files: PlanFile[] = assignments.map((assignment) => ({
      id: assignment.id,
      studentId: assignment.studentId,
      supervisorId: assignment.subject.supervisorId,
      subjectTitle: assignment.subject.title,
      isComplete: missingDocuments(assignment.documents).length === 0,
      hasDefense: assignment.defense !== null,
    }));
    const planSlots = slots.map((slot) => ({ ...slot, isTaken: slot.defense !== null }));
    const { proposals, unplaced } = proposeSchedule({
      now,
      pool,
      files: request.assignmentIds
        ? pick(files, request.assignmentIds, "Un des dossiers demandés n'existe pas.")
        : files.filter((file) => file.isComplete && !file.hasDefense),
      slots: request.slotIds ? pick(planSlots, request.slotIds, UNKNOWN_SLOT) : planSlots,
      defenses: defenses.map((row) => ({
        ...bookingOf(row),
        isThisYear: row.assignment.subject.academicYear === year,
      })),
    });
    return {
      proposals: proposals.map((line) => ({ ...line, slot: toSlotView(line.slot, null) })),
      unplaced,
    };
  }

  private async examinerPool(caller: Caller, wanted: string[] | null): Promise<string[]> {
    const teachers = await this.reference.activeTeachers(caller);
    const active = new Set(teachers.map((teacher) => teacher.id));
    if (!wanted) return [...active];
    if (!wanted.every((id) => active.has(id))) {
      throw validationFailed([
        {
          path: 'teacherIds',
          rule: 'NOT_ACTIVE_TEACHER',
          message: 'Le vivier ne peut contenir que des enseignants en activité.',
        },
      ]);
    }
    return wanted;
  }
}
