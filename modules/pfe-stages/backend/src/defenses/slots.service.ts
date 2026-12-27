import { Injectable } from '@nestjs/common';
import type { Caller } from '../common/caller.js';
import { Clock } from '../common/clock.js';
import { assertUuid, moduleError, notFound, validationFailed } from '../common/errors.js';
import { acquireLock } from '../database/locks.js';
import { PrismaService } from '../database/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { ReferenceData } from '../reference/reference-data.js';
import { PLANNING_LOCK } from './defense-record.js';
import { UNKNOWN_SLOT, readSlot, readSlotQuery, toSlotView, type SlotView } from './slot-rules.js';

const isOverlap = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.message.includes('defense_slots_no_overlap');

/** Plages horaires des salles du référentiel où une soutenance peut se tenir (PFE-24). */
@Injectable()
export class SlotsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reference: ReferenceData,
    private readonly clock: Clock,
  ) {}

  async list(query: Record<string, unknown>): Promise<SlotView[]> {
    const { roomId, free, from } = readSlotQuery(query, this.clock.now());
    const where: Prisma.DefenseSlotWhereInput = { endsAt: { gt: from } };
    if (roomId) where.roomId = roomId;
    if (free !== null) where.defense = free ? { is: null } : { isNot: null };
    const slots = await this.prisma.defenseSlot.findMany({
      where,
      include: { defense: { select: { id: true } } },
      orderBy: [{ startsAt: 'asc' }, { roomId: 'asc' }, { id: 'asc' }],
    });
    return slots.map((slot) => toSlotView(slot, slot.defense?.id ?? null));
  }

  async create(caller: Caller, body: unknown): Promise<SlotView> {
    const content = readSlot(body, this.clock.now());
    const room = await this.reference.room(caller, content.roomId);
    if (!room?.active) {
      throw validationFailed([
        {
          path: 'roomId',
          rule: 'NOT_ALLOWED',
          message: "Cette salle n'existe pas ou est hors service.",
        },
      ]);
    }
    try {
      const slot = await this.prisma.defenseSlot.create({
        data: { ...content, createdBy: caller.personId },
      });
      return toSlotView(slot, null);
    } catch (error) {
      if (!isOverlap(error)) throw error;
      throw moduleError(
        409,
        'SLOT_OVERLAP',
        'Cette salle a déjà une plage à ces heures. Choisissez un autre horaire ou une autre salle.',
      );
    }
  }

  async remove(id: string): Promise<void> {
    assertUuid(id, UNKNOWN_SLOT);
    await this.prisma.$transaction(async (tx) => {
      await acquireLock(tx, PLANNING_LOCK);
      const slot = await tx.defenseSlot.findUnique({ where: { id }, include: { defense: true } });
      if (!slot) throw notFound(UNKNOWN_SLOT);
      if (slot.defense) {
        throw moduleError(
          409,
          'SLOT_IN_USE',
          "Une soutenance occupe cette plage. Déplacez-la ou annulez-la d'abord.",
        );
      }
      await tx.defenseSlot.delete({ where: { id } });
    });
  }
}
