import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { LitanPrismaService } from '../database/litan-prisma.service.js';
import { AuditService } from '../common/audit.service.js';
import { litanException, notFound, parseOrThrow } from '../common/errors.js';
import { ReferentielService } from '../referentiel/referentiel.service.js';

const litanRoleEnum = z.enum(['ADMIN', 'TEAM_LEAD', 'MEMBER', 'ASSOCIATE', 'GUEST']);

const upsertMemberSchema = z.object({
  personId: z
    .string()
    .trim()
    .regex(/^(etu|ens|adm|tst)-[a-z0-9-]+$/i, 'Identifiant ESTIN invalide (ex. ens-0009).'),
  role: litanRoleEnum,
  teamId: z.string().trim().nullable().optional(),
  isActive: z.boolean().optional(),
});

const updateMemberSchema = z.object({
  role: litanRoleEnum.optional(),
  teamId: z.string().trim().nullable().optional(),
  isActive: z.boolean().optional(),
});

@Injectable()
export class MembersService {
  constructor(
    private readonly prisma: LitanPrismaService,
    private readonly audit: AuditService,
    private readonly referentiel: ReferentielService,
  ) {}

  async list() {
    const members = await this.prisma.labMember.findMany({
      include: { team: { select: { id: true, name: true } } },
      orderBy: [{ role: 'asc' }, { personId: 'asc' }],
    });
    const persons = await this.referentiel.resolvePersons(members.map((m) => m.personId));
    return members.map((m) => ({
      ...m,
      person: persons.get(m.personId) ?? {
        id: m.personId,
        fullName: null,
        email: null,
        kind: 'unknown',
      },
    }));
  }

  async upsert(input: unknown, actorPersonId: string) {
    const data = parseOrThrow(upsertMemberSchema, input);
    const personId = data.personId.toLowerCase();

    return this.prisma.$transaction(async (tx) => {
      const member = await tx.labMember.upsert({
        where: { personId },
        create: {
          personId,
          role: data.role,
          teamId: data.teamId ?? null,
          isActive: data.isActive ?? true,
        },
        update: {
          role: data.role,
          teamId: data.teamId !== undefined ? data.teamId : undefined,
          isActive: data.isActive !== undefined ? data.isActive : undefined,
        },
        include: { team: { select: { id: true, name: true } } },
      });

      await this.audit.log(
        {
          actorPersonId,
          action: 'MEMBER_UPSERT',
          entityType: 'LabMember',
          entityId: personId,
          payload: { role: member.role, teamId: member.teamId, isActive: member.isActive },
        },
        tx,
      );
      return member;
    });
  }

  async update(personId: string, input: unknown, actorPersonId: string) {
    const data = parseOrThrow(updateMemberSchema, input);
    const existing = await this.prisma.labMember.findUnique({ where: { personId } });
    if (!existing) throw notFound('LabMember', personId);

    // Protège contre la désactivation ou rétrogradation du dernier administrateur actif.
    const losesAdmin =
      existing.role === 'ADMIN' &&
      existing.isActive &&
      ((data.role !== undefined && data.role !== 'ADMIN') || data.isActive === false);

    if (losesAdmin) {
      const activeAdmins = await this.prisma.labMember.count({
        where: { role: 'ADMIN', isActive: true },
      });
      if (activeAdmins <= 1) {
        throw litanException(
          422,
          'LAST_ADMIN',
          'Impossible de désactiver ou rétrograder le dernier administrateur actif.',
        );
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.labMember.update({
        where: { personId },
        data,
        include: { team: { select: { id: true, name: true } } },
      });
      await this.audit.log(
        {
          actorPersonId,
          action: 'MEMBER_UPDATE',
          entityType: 'LabMember',
          entityId: personId,
          payload: data,
        },
        tx,
      );
      return updated;
    });
  }

  searchDirectory(query: string) {
    return this.referentiel.searchDirectory(query);
  }
}
