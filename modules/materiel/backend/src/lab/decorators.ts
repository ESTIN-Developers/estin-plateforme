import {
  Controller,
  SetMetadata,
  UseGuards,
  UseInterceptors,
  applyDecorators,
  createParamDecorator,
  type ExecutionContext,
} from '@nestjs/common';
import { Roles } from '@estin/identity-auth';
import type { JournalAction } from '../journal/journal-actions.js';
import { LabRoleGuard, type LabRequest } from './lab-role.guard.js';
import { PERMISSIONS, type LabRole, type Permission } from './lab-roles.js';
import { RefusalInterceptor } from './refusal.interceptor.js';

export const LAB_ROLES_KEY = 'materiel:lab-roles';
export const ACTION_KEY = 'materiel:action';

/** Membre du laboratoire qui appelle, lu en base par LabRoleGuard. */
export interface CurrentLabMember {
  personId: string;
  role: LabRole;
  /** Nom du jeton, pour l'affichage uniquement : jamais stocké. */
  name: string;
}

/**
 * Contrôleur du module : les quatre rôles de la plateforme passent le guard de P1, puis LabRoleGuard
 * vérifie le rôle de laboratoire. Une route sans `@Allow(...)` reste fermée.
 */
export const LabController = (path: string) =>
  applyDecorators(
    Controller(path),
    Roles('student', 'teacher', 'administration', 'department-head'),
    UseGuards(LabRoleGuard),
    UseInterceptors(RefusalInterceptor),
  );

/** Droit exigé par la route, et action inscrite au journal si elle est refusée. */
export const Allow = (permission: Permission | 'member', action: JournalAction = 'page.view') =>
  applyDecorators(
    SetMetadata(
      LAB_ROLES_KEY,
      permission === 'member' ? PERMISSIONS.viewEquipment : PERMISSIONS[permission],
    ),
    SetMetadata(ACTION_KEY, action),
  );

export const Me = createParamDecorator((_data: unknown, context: ExecutionContext) => {
  const member = context.switchToHttp().getRequest<LabRequest>().labMember;
  if (!member) throw new Error('@Me() utilisé hors d’un LabController.');
  return member;
});
