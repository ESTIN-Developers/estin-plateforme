import { Controller, Get } from '@nestjs/common';
import { Public } from '@estin/identity-auth';
import { JournalService } from './journal/journal.service.js';
import { Allow, LabController, Me, type CurrentLabMember } from './lab/decorators.js';
import { permissionsOf, type LabRole, type Permission } from './lab/lab-roles.js';

@Controller('materiel')
export class HealthController {
  @Public()
  @Get('health')
  health(): { status: 'ok' } {
    return { status: 'ok' };
  }
}

@LabController('materiel/me')
export class MeController {
  constructor(private readonly journal: JournalService) {}

  /** Rôle et droits de la personne connectée ; ouvre chaque page, donc trace l'accès au module. */
  @Allow('member', 'module.access')
  @Get()
  async me(@Me() me: CurrentLabMember): Promise<{
    personId: string;
    name: string;
    role: LabRole;
    permissions: Permission[];
  }> {
    await this.journal.moduleAccess(me.personId);
    return { ...me, permissions: permissionsOf(me.role) };
  }
}
