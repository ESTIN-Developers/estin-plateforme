import { Injectable } from '@nestjs/common';
import type { Caller } from '../common/caller.js';
import { Clock } from '../common/clock.js';
import { assertUuid, assertValid, moduleError, notFound } from '../common/errors.js';
import { acquireLock } from '../database/locks.js';
import { PrismaService, type Tx } from '../database/prisma.service.js';
import { lockPfeFile, missingDocuments, type DocumentType } from '../documents/pfe-file.js';
import type { DefenseSlot } from '../generated/prisma/client.js';
import { ReferenceData } from '../reference/reference-data.js';
import { conflictMessage, findConflicts, seatsOf, type People } from './conflict-rules.js';
import {
  rescheduledConvocations,
  scheduledConvocations,
  sendAll,
  unscheduledConvocations,
} from './convocations.js';
import {
  DEFENSE_INCLUDE,
  PLANNING_LOCK,
  auditDefense,
  bookingOf,
  factsOf,
  findDefense,
  lockDefense,
  overlappingSlots,
  toDefenseView,
  type DefenseRow,
  type DefenseView,
} from './defense-record.js';
import { isSameJury, juryErrors, readReschedule, readSchedule } from './defense-rules.js';
import { UNKNOWN_SLOT } from './slot-rules.js';

const UNKNOWN_FILE = "Ce dossier n'existe pas.";

const DOCUMENT_LABELS: Record<DocumentType, string> = {
  authorization: "l'autorisation de soutenance",
  thesis: 'le mémoire',
  plagiarism_report: 'le rapport de plagiat',
};

/** Noms affichables des personnes et des salles, par identifiant. */
type Names = ReadonlyMap<string, string>;

/**
 * Programme, déplace et annule les soutenances (PFE-25, PFE-26). Chaque changement prend le verrou du
 * planning avant de chercher les conflits : deux programmations ne passent jamais ensemble.
 */
@Injectable()
export class SchedulingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reference: ReferenceData,
    private readonly clock: Clock,
  ) {}

  async schedule(caller: Caller, body: unknown): Promise<DefenseView> {
    const { assignmentId, slotId, examiners } = readSchedule(body);
    assertUuid(assignmentId, UNKNOWN_FILE);
    const file = await this.prisma.assignment.findUnique({
      where: { id: assignmentId },
      include: { subject: true },
    });
    if (file?.status !== 'active') throw notFound(UNKNOWN_FILE);
    const people = {
      studentId: file.studentId,
      supervisorId: file.subject.supervisorId,
      examiners,
    };
    const names = await this.checkJuryAndReadNames(
      caller,
      people,
      await this.findSlot(this.prisma, slotId),
    );

    return this.prisma.$transaction(async (tx) => {
      await acquireLock(tx, PLANNING_LOCK);
      await this.assertSchedulable(tx, assignmentId);
      const slot = await this.findSlot(tx, slotId);
      this.assertNotStarted(slot);
      await this.assertNoConflict(tx, slot, people, names);
      const row = await tx.defense.create({
        data: {
          assignmentId,
          slotId,
          scheduledBy: caller.personId,
          examiners: { create: examiners },
        },
        include: DEFENSE_INCLUDE,
      });
      const facts = factsOf(row);
      await auditDefense(tx, caller.personId, 'defense_scheduled', facts, row.slot);
      await sendAll(tx, scheduledConvocations({ facts, slot: row.slot }));
      return toDefenseView(row);
    });
  }

  /**
   * Change la plage ou le jury d'une soutenance pas encore tenue. Garder sa plage reste permis après
   * son début, pour corriger un jury.
   */
  async reschedule(caller: Caller, id: string, body: unknown): Promise<DefenseView> {
    const { slotId, examiners } = readReschedule(body);
    const current = factsOf(await findDefense(this.prisma, id));
    const people = { ...current, examiners };
    const names = await this.checkJuryAndReadNames(
      caller,
      people,
      await this.findSlot(this.prisma, slotId),
    );

    return this.prisma.$transaction(async (tx) => {
      const row = await this.lockScheduled(tx, id, current.assignmentId);
      const slot = await this.findSlot(tx, slotId);
      if (slot.id !== row.slotId) this.assertNotStarted(slot);
      await this.assertNoConflict(tx, slot, people, names, id);
      const updated = await tx.defense.update({
        where: { id },
        data: {
          slotId,
          updatedAt: this.clock.now(),
          examiners: { deleteMany: {}, create: examiners },
        },
        include: DEFENSE_INCLUDE,
      });
      const before = { facts: factsOf(row), slot: row.slot };
      if (slot.id === row.slotId && isSameJury(before.facts.examiners, examiners)) {
        return toDefenseView(updated);
      }
      const after = { facts: factsOf(updated), slot: updated.slot };
      await auditDefense(tx, caller.personId, 'defense_rescheduled', after.facts, after.slot);
      await sendAll(tx, rescheduledConvocations(before, after));
      return toDefenseView(updated);
    });
  }

  /** Annule une soutenance pas encore tenue : la plage se libère, les pièces redeviennent modifiables. */
  async unschedule(caller: Caller, id: string): Promise<void> {
    const { assignmentId } = await findDefense(this.prisma, id);
    await this.prisma.$transaction(async (tx) => {
      const row = await this.lockScheduled(tx, id, assignmentId);
      await tx.defense.delete({ where: { id } });
      const facts = factsOf(row);
      await auditDefense(tx, caller.personId, 'defense_unscheduled', facts, row.slot);
      await sendAll(tx, unscheduledConvocations({ facts, slot: row.slot }));
    });
  }

  private async findSlot(db: Tx, id: string): Promise<DefenseSlot> {
    assertUuid(id, UNKNOWN_SLOT);
    const slot = await db.defenseSlot.findUnique({ where: { id } });
    if (!slot) throw notFound(UNKNOWN_SLOT);
    return slot;
  }

  /**
   * Avant la transaction : vérifie les examinateurs au référentiel et y lit les noms qu'un conflit
   * pourrait citer.
   */
  private async checkJuryAndReadNames(
    caller: Caller,
    people: People,
    slot: DefenseSlot,
  ): Promise<Names> {
    const nearby = await this.prisma.defenseSlot.findMany({
      where: overlappingSlots(slot),
      select: { roomId: true },
    });
    const [teachers, students, rooms] = await Promise.all([
      this.reference.teachers(caller, [
        people.supervisorId,
        ...people.examiners.map((examiner) => examiner.teacherId),
      ]),
      this.reference.students(caller, [people.studentId]),
      this.reference.rooms(
        caller,
        nearby.map(({ roomId }) => roomId),
      ),
    ]);
    assertValid(juryErrors(people, teachers));
    return new Map([
      ...[...teachers.values()].map(
        (t) => [t.id, `${t.title} ${t.firstName} ${t.lastName}`] as const,
      ),
      ...[...students.values()].map((s) => [s.id, `${s.firstName} ${s.lastName}`] as const),
      ...[...rooms.values()].map((room) => [room.id, room.label] as const),
    ]);
  }

  /** Verrouille le dossier : seul un dossier actif, complet et sans soutenance se programme. */
  private async assertSchedulable(tx: Tx, assignmentId: string): Promise<void> {
    const file = await lockPfeFile(tx, assignmentId);
    if (file?.status !== 'active') throw notFound(UNKNOWN_FILE);
    const missing = missingDocuments(file.documents);
    if (missing.length > 0) {
      const labels = missing.map((type) => DOCUMENT_LABELS[type]).join(', ');
      throw moduleError(
        409,
        'FILE_INCOMPLETE',
        `Le dossier est incomplet, il manque : ${labels}. Complétez-le avant de programmer.`,
        { missing },
      );
    }
    if (file.defense) {
      throw moduleError(
        409,
        'DEFENSE_EXISTS',
        'Ce dossier a déjà une soutenance. Modifiez-la ou annulez-la.',
      );
    }
  }

  private assertNotStarted(slot: DefenseSlot): void {
    if (slot.startsAt <= this.clock.now()) {
      throw moduleError(
        409,
        'SLOT_STARTED',
        'Cette plage a déjà commencé. Choisissez une plage à venir.',
      );
    }
  }

  private async assertNoConflict(
    tx: Tx,
    slot: DefenseSlot,
    people: People,
    names: Names,
    excludedId?: string,
  ): Promise<void> {
    const others = await tx.defense.findMany({
      where: {
        slot: overlappingSlots(slot),
        ...(excludedId ? { id: { not: excludedId } } : {}),
      },
      include: DEFENSE_INCLUDE,
    });
    const conflicts = findConflicts({ ...slot, seats: seatsOf(people) }, others.map(bookingOf));
    const [first] = conflicts;
    if (first) {
      throw moduleError(409, 'DEFENSE_CONFLICT', conflictMessage(first, conflicts.length, names), {
        conflicts,
      });
    }
  }

  /** Verrous dans l'ordre commun : planning, dossier, soutenance. */
  private async lockScheduled(tx: Tx, id: string, assignmentId: string): Promise<DefenseRow> {
    await acquireLock(tx, PLANNING_LOCK);
    await lockPfeFile(tx, assignmentId);
    const row = await lockDefense(tx, id);
    if (row.status !== 'scheduled') {
      throw moduleError(
        409,
        'DEFENSE_STATUS_INVALID',
        'Cette soutenance a déjà eu lieu : elle ne peut plus être modifiée ni annulée.',
      );
    }
    return row;
  }
}
