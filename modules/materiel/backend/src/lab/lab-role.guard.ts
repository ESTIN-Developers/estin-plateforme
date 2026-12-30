import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthenticatedUser } from '@estin/identity-auth';
import { ApiException } from '@estin/shell-nest';
import { MATERIEL_ERRORS } from '../common/errors.js';
import { MaterielPrismaService } from '../database/materiel-prisma.service.js';
import type { JournalAction } from '../journal/journal-actions.js';
import { JournalService } from '../journal/journal.service.js';
import type { CurrentLabMember } from './decorators.js';
import type { LabRole } from './lab-roles.js';

export interface LabRequest {
  method: string;
  originalUrl: string;
  user?: AuthenticatedUser;
  labMember?: CurrentLabMember;
}

/**
 * Rôle de laboratoire, relu en base à chaque appel : un changement de rôle ou une désactivation
 * s'applique aussitôt. Fermé par défaut : pas d'adhésion, adhésion inactive, ou route sans `@Allow`.
 */
@Injectable()
export class LabRoleGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: MaterielPrismaService,
    private readonly journal: JournalService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<LabRequest>();
    const user = request.user;
    if (!user) return false;

    const member = await this.prisma.member.findUnique({ where: { personId: user.personId } });
    // Clés écrites en toutes lettres : decorators.ts importe ce fichier.
    const allowed = this.reflector.get<LabRole[]>('materiel:lab-roles', context.getHandler()) ?? [];
    const refusal = refusalOf(member, allowed);
    if (refusal || !member) {
      const action =
        this.reflector.get<JournalAction>('materiel:action', context.getHandler()) ?? 'page.view';
      if (refusal) {
        await this.journal.refused(user.personId, action, request, refusal.body.code);
        throw refusal;
      }
      return false;
    }
    request.labMember = { personId: user.personId, role: member.role, name: user.name };
    return true;
  }
}

export function refusalOf(
  member: { role: LabRole; active: boolean } | null,
  allowed: readonly LabRole[],
): ApiException | undefined {
  if (!member) {
    return new ApiException(
      403,
      MATERIEL_ERRORS.NOT_A_MEMBER,
      "Vous n'êtes pas membre du laboratoire LITAN. Demandez l'accès à son administrateur.",
    );
  }
  if (!member.active) {
    return new ApiException(
      403,
      MATERIEL_ERRORS.MEMBERSHIP_INACTIVE,
      'Votre accès au laboratoire LITAN est désactivé. Adressez-vous à son administrateur.',
    );
  }
  if (!allowed.includes(member.role)) {
    return new ApiException(
      403,
      MATERIEL_ERRORS.ROLE_FORBIDDEN,
      'Votre rôle dans le laboratoire ne permet pas cette action.',
      { requiredLabRoles: [...allowed] } as never,
    );
  }
  return undefined;
}
