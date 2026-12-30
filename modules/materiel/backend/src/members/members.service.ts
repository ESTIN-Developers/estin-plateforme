import { Injectable } from '@nestjs/common';
import { ErrorCode } from '@estin/shell-errors';
import { ApiException } from '@estin/shell-nest';
import { MATERIEL_ERRORS, conflict, isUniqueViolation, notFound } from '../common/errors.js';
import { skipTake, toPage, type Page } from '../common/pagination.js';
import { MaterielPrismaService } from '../database/materiel-prisma.service.js';
import { DirectoryClient, type PersonRef } from '../directory/directory.client.js';
import type { Member } from '../generated/prisma/client.js';
import { JournalService } from '../journal/journal.service.js';
import type { CurrentLabMember } from '../lab/decorators.js';
import type { LabRole } from '../lab/lab-roles.js';

export interface MemberInput {
  personId: string;
  role: LabRole;
}

export interface MemberPatch {
  role?: LabRole | undefined;
  active?: boolean | undefined;
}

export interface MemberView {
  person: PersonRef;
  role: LabRole;
  active: boolean;
  createdAt: string;
}

/** Membres du laboratoire (US02). Jamais de suppression : une adhésion se désactive. */
@Injectable()
export class MembersService {
  constructor(
    private readonly prisma: MaterielPrismaService,
    private readonly directory: DirectoryClient,
    private readonly journal: JournalService,
  ) {}

  async list(page?: number): Promise<Page<MemberView>> {
    const [members, total] = await Promise.all([
      this.prisma.member.findMany({
        orderBy: [{ active: 'desc' }, { role: 'asc' }, { personId: 'asc' }],
        ...skipTake(page),
      }),
      this.prisma.member.count(),
    ]);
    const people = await this.directory.resolve(members.map((member) => member.personId));
    return toPage(
      members.map((member) => toView(member, people.ref(member.personId))),
      total,
      page,
    );
  }

  /** Membres actifs, pour le choix d'un utilisateur ou d'un intervenant. */
  async assignable(): Promise<PersonRef[]> {
    const members = await this.prisma.member.findMany({
      where: { active: true },
      orderBy: { personId: 'asc' },
      select: { personId: true },
    });
    const people = await this.directory.resolve(members.map((member) => member.personId));
    return members.map((member) => people.ref(member.personId));
  }

  async create(actor: CurrentLabMember, input: MemberInput): Promise<MemberView> {
    try {
      const member = await this.prisma.$transaction(async (tx) => {
        const created = await tx.member.create({ data: input });
        await this.journal.record(tx, {
          actorId: actor.personId,
          action: 'member.create',
          object: input.personId,
          detail: { role: input.role },
        });
        return created;
      });
      return this.view(member);
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      throw ApiException.fromCatalogue(
        ErrorCode.RESOURCE_CONFLICT,
        { field: 'personId' },
        'Cette personne est déjà membre du laboratoire.',
      );
    }
  }

  async update(actor: CurrentLabMember, personId: string, patch: MemberPatch): Promise<MemberView> {
    const updated = await this.prisma.$transaction(async (tx) => {
      // Verrou sur les administrateurs actifs : deux retraits simultanés ne peuvent pas tous passer.
      const admins = await tx.$queryRaw<{ person_id: string }[]>`
        SELECT person_id FROM materiel.members
         WHERE role = 'admin' AND active ORDER BY person_id FOR UPDATE`;
      const member = await tx.member.findUnique({ where: { personId } });
      if (!member) throw notFound("Cette personne n'est pas membre du laboratoire.");

      const role = patch.role ?? member.role;
      const active = patch.active ?? member.active;
      const wasAdmin = member.role === 'admin' && member.active;
      if (wasAdmin && (role !== 'admin' || !active) && admins.length === 1) {
        throw conflict(
          MATERIEL_ERRORS.LAST_ADMIN,
          'Le laboratoire doit garder au moins un administrateur actif.',
        );
      }
      if (role !== member.role) {
        await this.journal.record(tx, {
          actorId: actor.personId,
          action: 'member.role_change',
          object: personId,
          detail: { from: member.role, to: role },
        });
      }
      if (active !== member.active) {
        await this.journal.record(tx, {
          actorId: actor.personId,
          action: active ? 'member.reactivate' : 'member.deactivate',
          object: personId,
        });
      }
      return tx.member.update({ where: { personId }, data: { role, active } });
    });
    return this.view(updated);
  }

  private async view(member: Member): Promise<MemberView> {
    const people = await this.directory.resolve([member.personId]);
    return toView(member, people.ref(member.personId));
  }
}

const toView = (member: Member, person: PersonRef): MemberView => ({
  person,
  role: member.role,
  active: member.active,
  createdAt: member.createdAt.toISOString(),
});
