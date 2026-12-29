import { Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '@estin/identity-auth';
import { ErrorCode } from '@estin/shell-errors';
import { ApiException } from '@estin/shell-nest';
import type { LitanRole } from '../generated/prisma/client.js';
import { LitanPrismaService } from '../database/litan-prisma.service.js';

export const LITAN_PERMISSIONS = {
  'equipment:read': ['ADMIN', 'TEAM_LEAD', 'MEMBER', 'ASSOCIATE', 'GUEST'],
  'equipment:history': ['ADMIN', 'TEAM_LEAD', 'MEMBER', 'ASSOCIATE'],
  'equipment:write': ['ADMIN'],
  'equipment:assign': ['ADMIN'],
  'equipment:qr': ['ADMIN'],
  'stock:read': ['ADMIN', 'TEAM_LEAD', 'MEMBER', 'ASSOCIATE'],
  'stock:write': ['ADMIN'],
  'loan:request': ['ADMIN', 'TEAM_LEAD', 'MEMBER', 'ASSOCIATE'],
  'loan:validate': ['ADMIN', 'TEAM_LEAD'],
  'loan:return': ['ADMIN', 'TEAM_LEAD'],
  'maintenance:report': ['ADMIN', 'TEAM_LEAD', 'MEMBER', 'ASSOCIATE'],
  'intervention:manage': ['ADMIN'],
  'request:create': ['ADMIN', 'TEAM_LEAD', 'MEMBER', 'ASSOCIATE'],
  'request:transition': ['ADMIN', 'TEAM_LEAD'],
  'audit:read': ['ADMIN'],
  'dashboard:read': ['ADMIN', 'TEAM_LEAD', 'MEMBER', 'ASSOCIATE', 'GUEST'],
  'export:read': ['ADMIN'],
  'member:manage': ['ADMIN'],
} as const satisfies Record<string, readonly LitanRole[]>;

export type LitanPermission = keyof typeof LITAN_PERMISSIONS;

export interface LitanActor {
  personId: string;
  litanRole: LitanRole;
  teamId: string | null;
  departmentId: string | null;
  estinRoles: readonly string[];
}

export function mapEstinRolesToLitanRole(roles: readonly string[]): LitanRole {
  if (roles.includes('administration')) return 'ADMIN';
  if (roles.includes('department-head')) return 'TEAM_LEAD';
  if (roles.includes('teacher')) return 'MEMBER';
  if (roles.includes('student')) return 'ASSOCIATE';
  return 'GUEST';
}

export function canLitan(role: LitanRole, permission: LitanPermission): boolean {
  return (LITAN_PERMISSIONS[permission] as readonly LitanRole[]).includes(role);
}

@Injectable()
export class LitanAccessService {
  constructor(private readonly prisma: LitanPrismaService) {}

  async resolveActor(user: AuthenticatedUser): Promise<LitanActor> {
    const member = await this.prisma.labMember.findUnique({
      where: { personId: user.personId },
    });

    if (member && !member.isActive) {
      throw ApiException.fromCatalogue(ErrorCode.AUTH_FORBIDDEN, {
        reason: 'Membre désactivé dans le module LITAN.',
      });
    }

    let teamId = member?.teamId ?? null;
    if (!teamId && user.departmentId) {
      const team = await this.prisma.team.findFirst({
        where: { departmentId: user.departmentId, isArchived: false },
        select: { id: true },
      });
      teamId = team?.id ?? null;
    }

    return {
      personId: user.personId,
      litanRole: member?.role ?? mapEstinRolesToLitanRole(user.roles),
      teamId,
      departmentId: user.departmentId ?? null,
      estinRoles: user.roles,
    };
  }

  async require(user: AuthenticatedUser, permission: LitanPermission): Promise<LitanActor> {
    const actor = await this.resolveActor(user);
    if (!canLitan(actor.litanRole, permission)) {
      throw ApiException.fromCatalogue(ErrorCode.AUTH_FORBIDDEN, { permission });
    }
    return actor;
  }
}
