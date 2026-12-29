import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Res } from '@nestjs/common';
import { CurrentUser, Roles, type AuthenticatedUser } from '@estin/identity-auth';
import { LitanAccessService } from '../common/litan-access.service.js';
import { ExportsService, type ExportFormat } from '../exports/exports.service.js';
import { MaintenanceService } from './maintenance.service.js';

interface BinaryResponse {
  setHeader(name: string, value: string): unknown;
  send(body: Buffer): unknown;
}

const ALL_ROLES = ['student', 'teacher', 'department-head', 'administration'] as const;

@Controller('litan')
export class MaintenanceController {
  constructor(
    private readonly service: MaintenanceService,
    private readonly exportsService: ExportsService,
    private readonly access: LitanAccessService,
  ) {}

  @Roles(...ALL_ROLES)
  @Get('interventions')
  async listInterventions(
    @CurrentUser() user: AuthenticatedUser,
    @Query('status') status?: string,
    @Query('equipmentId') equipmentId?: string,
  ) {
    await this.access.require(user, 'maintenance:report');
    return { items: await this.service.listInterventions(status, equipmentId) };
  }

  @Roles(...ALL_ROLES)
  @Post('interventions')
  async reportFailure(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) {
    const actor = await this.access.require(user, 'maintenance:report');
    return this.service.reportFailure(body, actor.personId);
  }

  @Roles('administration')
  @Post('interventions/records')
  async recordIntervention(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) {
    const actor = await this.access.require(user, 'intervention:manage');
    return this.service.recordIntervention(body, actor.personId);
  }

  @Roles('administration')
  @Post('interventions/:id/close')
  async closeIntervention(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const actor = await this.access.require(user, 'intervention:manage');
    return this.service.closeIntervention(id, body, actor.personId);
  }

  @Roles('administration')
  @Get('interventions/export')
  async exportInterventions(
    @CurrentUser() user: AuthenticatedUser,
    @Query('format') formatParam: string | undefined,
    @Res() res: BinaryResponse,
  ) {
    await this.access.require(user, 'export:read');
    const format: ExportFormat = formatParam === 'pdf' ? 'pdf' : 'xlsx';
    const file = await this.exportsService.exportInterventions(format);
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.send(file.buffer);
  }

  // ---------- Plans préventifs ----------

  @Roles('administration')
  @Get('maintenance-plans')
  async listPlans(@CurrentUser() user: AuthenticatedUser) {
    await this.access.require(user, 'intervention:manage');
    return { items: await this.service.listPlans() };
  }

  @Roles('administration')
  @Post('maintenance-plans')
  async createPlan(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) {
    const actor = await this.access.require(user, 'intervention:manage');
    return this.service.createPlan(body, actor.personId);
  }

  @Roles('administration')
  @Patch('maintenance-plans/:id')
  async updatePlan(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const actor = await this.access.require(user, 'intervention:manage');
    return this.service.updatePlan(id, body, actor.personId);
  }

  @Roles('administration')
  @Delete('maintenance-plans/:id')
  async deletePlan(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    const actor = await this.access.require(user, 'intervention:manage');
    return this.service.deletePlan(id, actor.personId);
  }
}
