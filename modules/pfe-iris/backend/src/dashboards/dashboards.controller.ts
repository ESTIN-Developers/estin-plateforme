import { Controller, Get } from '@nestjs/common';
import { Roles } from '@estin/identity-auth';
import { Caller, type RequestCaller } from '../common/caller.decorator.js';
import { DashboardsService, type DashboardResponse } from './dashboards.service.js';

/** Tableau de bord adapté au rôle de l'appelant (`/api/v1/pfe-iris/dashboards/me`). */
@Controller('pfe-iris/dashboards')
export class DashboardsController {
  constructor(private readonly dashboards: DashboardsService) {}

  @Get('me')
  @Roles('student', 'teacher', 'department-head', 'administration')
  getMyDashboard(@Caller() caller: RequestCaller): Promise<DashboardResponse> {
    return this.dashboards.getMyDashboard(caller);
  }
}
