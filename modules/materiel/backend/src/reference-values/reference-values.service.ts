import { Injectable } from '@nestjs/common';
import { ErrorCode } from '@estin/shell-errors';
import { ApiException } from '@estin/shell-nest';
import { isUniqueViolation } from '../common/errors.js';
import { fieldError } from '../common/validation.js';
import { MaterielPrismaService, type Db } from '../database/materiel-prisma.service.js';
import type { ReferenceKind } from '../generated/prisma/enums.js';
import { JournalService } from '../journal/journal.service.js';
import type { CurrentLabMember } from '../lab/decorators.js';

export interface ReferenceValueView {
  id: string;
  kind: ReferenceKind;
  label: string;
}

/** Clé d'unicité : sans accents, sans casse, espaces réduits (« Salle  2 » = « salle 2 »). */
export const labelKey = (label: string): string =>
  label
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

@Injectable()
export class ReferenceValuesService {
  constructor(
    private readonly prisma: MaterielPrismaService,
    private readonly journal: JournalService,
  ) {}

  list(kind?: ReferenceKind): Promise<ReferenceValueView[]> {
    return this.prisma.referenceValue.findMany({
      where: kind ? { kind } : {},
      orderBy: [{ kind: 'asc' }, { labelKey: 'asc' }],
      select: { id: true, kind: true, label: true },
    });
  }

  async create(
    actor: CurrentLabMember,
    input: { kind: ReferenceKind; label: string },
  ): Promise<ReferenceValueView> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const value = await tx.referenceValue.create({
          data: { ...input, labelKey: labelKey(input.label) },
          select: { id: true, kind: true, label: true },
        });
        await this.journal.record(tx, {
          actorId: actor.personId,
          action: 'reference.create',
          object: input.label,
          detail: { kind: input.kind },
        });
        return value;
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      throw ApiException.fromCatalogue(
        ErrorCode.RESOURCE_CONFLICT,
        { field: 'label' },
        'Cette valeur existe déjà dans la liste.',
      );
    }
  }
}

/** Refuse (422) un identifiant absent de la liste attendue. */
export async function requireReference(
  db: Db,
  id: string,
  kind: ReferenceKind,
  field: string,
): Promise<void> {
  const value = await db.referenceValue.findFirst({ where: { id, kind }, select: { id: true } });
  if (!value) throw fieldError(field, 'Choisissez une valeur de la liste.');
}
