import { Injectable } from '@nestjs/common';
import { academicYearOf } from '../common/academic-year.js';
import { isAdmin, type Caller } from '../common/caller.js';
import { Clock } from '../common/clock.js';
import { assertValid, forbidden, moduleError, notFound } from '../common/errors.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { isExpectedAt } from './conflict-rules.js';
import {
  DEFENSE_INCLUDE,
  UNKNOWN_DEFENSE,
  auditDefense,
  factsOf,
  findDefense,
  lockDefense,
  toDefenseView,
  type DefenseView,
} from './defense-record.js';
import { isDefenseStatus } from './defense-rules.js';

const statusConflict = () =>
  moduleError(
    409,
    'DEFENSE_STATUS_INVALID',
    'Le statut actuel de la soutenance ne permet pas cette action. Actualisez la page.',
  );

/** Consultation des soutenances, tenue (PFE-29) et archivage du dossier (PFE-32). */
@Injectable()
export class DefensesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {}

  /**
   * Soutenances de l'année en cours, par début : toutes pour la scolarité ; sinon celles où
   * l'appelant est attendu (étudiant, encadrant ou examinateur).
   */
  async list(caller: Caller, status?: string): Promise<DefenseView[]> {
    assertValid(
      status && !isDefenseStatus(status)
        ? [{ path: 'query.status', rule: 'NOT_ALLOWED', message: 'Ce filtre est invalide.' }]
        : [],
    );
    const where: Prisma.DefenseWhereInput = {
      assignment: { subject: { academicYear: academicYearOf(this.clock.now()) } },
    };
    if (status) where.status = status;
    if (!isAdmin(caller)) {
      where.OR = [
        { assignment: { studentId: caller.personId } },
        { assignment: { subject: { supervisorId: caller.personId } } },
        { examiners: { some: { teacherId: caller.personId } } },
      ];
    }
    const rows = await this.prisma.defense.findMany({
      where,
      include: DEFENSE_INCLUDE,
      orderBy: [{ slot: { startsAt: 'asc' } }, { slot: { roomId: 'asc' } }, { id: 'asc' }],
    });
    return rows.map(toDefenseView);
  }

  async get(caller: Caller, id: string): Promise<DefenseView> {
    const row = await findDefense(this.prisma, id);
    if (!isAdmin(caller) && !isExpectedAt(factsOf(row), caller.personId)) {
      throw notFound(UNKNOWN_DEFENSE);
    }
    return toDefenseView(row);
  }

  /** Le président du jury ou la scolarité constate la tenue, une fois la plage commencée. */
  async hold(caller: Caller, id: string): Promise<DefenseView> {
    return this.prisma.$transaction(async (tx) => {
      const row = await lockDefense(tx, id);
      const facts = factsOf(row);
      const isPresident = facts.examiners.some(
        (examiner) => examiner.role === 'president' && examiner.teacherId === caller.personId,
      );
      if (!isAdmin(caller) && !isPresident) {
        throw isExpectedAt(facts, caller.personId) ? forbidden() : notFound(UNKNOWN_DEFENSE);
      }
      if (row.status !== 'scheduled') throw statusConflict();
      const now = this.clock.now();
      if (row.slot.startsAt > now) {
        throw moduleError(
          409,
          'DEFENSE_NOT_STARTED',
          "La soutenance n'a pas encore commencé : revenez à partir de son heure de début.",
        );
      }
      const held = await tx.defense.update({
        where: { id },
        data: { status: 'held', heldAt: now, updatedAt: now },
        include: DEFENSE_INCLUDE,
      });
      await auditDefense(tx, caller.personId, 'defense_held', facts, row.slot);
      return toDefenseView(held);
    });
  }

  /** La scolarité clôt le dossier une fois le rapport déposé. */
  async archive(caller: Caller, id: string): Promise<DefenseView> {
    return this.prisma.$transaction(async (tx) => {
      const row = await lockDefense(tx, id);
      if (row.status !== 'report_submitted') throw statusConflict();
      const now = this.clock.now();
      const archived = await tx.defense.update({
        where: { id },
        data: { status: 'archived', archivedAt: now, updatedAt: now },
        include: DEFENSE_INCLUDE,
      });
      await auditDefense(tx, caller.personId, 'defense_archived', factsOf(row), row.slot);
      return toDefenseView(archived);
    });
  }
}
