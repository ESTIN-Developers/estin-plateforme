import { Controller, Get } from '@nestjs/common';
import { CurrentUser, Public, Roles, type AuthenticatedUser } from '@estin/identity-auth';
import { LitanAccessService } from '../common/litan-access.service.js';
import { DashboardService } from '../dashboard/dashboard.service.js';

const ALL_ROLES = ['student', 'teacher', 'department-head', 'administration'] as const;

@Controller('litan')
export class HealthController {
  constructor(
    private readonly access: LitanAccessService,
    private readonly dashboard: DashboardService,
  ) {}

  @Public()
  @Get('health')
  health(): { status: 'ok'; module: 'litan' } {
    return { status: 'ok', module: 'litan' };
  }

  @Roles(...ALL_ROLES)
  @Get('dashboard')
  async getDashboard(@CurrentUser() user: AuthenticatedUser) {
    const actor = await this.access.require(user, 'dashboard:read');
    return this.dashboard.getSummary(actor);
  }
}
