import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Res } from '@nestjs/common';
import { CurrentUser, Roles, type AuthenticatedUser } from '@estin/identity-auth';
import { LitanAccessService } from '../common/litan-access.service.js';
import { ExportsService, type ExportFormat } from '../exports/exports.service.js';
import { EquipmentService, type EquipmentListQuery } from './equipment.service.js';

interface BinaryResponse {
  setHeader(name: string, value: string): unknown;
  send(body: Buffer): unknown;
}

const ALL_ROLES = ['student', 'teacher', 'department-head', 'administration'] as const;

@Controller('litan/equipment')
export class EquipmentController {
  constructor(
    private readonly service: EquipmentService,
    private readonly exportsService: ExportsService,
    private readonly access: LitanAccessService,
  ) {}

  @Roles(...ALL_ROLES)
  @Get()
  async list(@CurrentUser() user: AuthenticatedUser, @Query() query: EquipmentListQuery) {
    await this.access.require(user, 'equipment:read');
    return this.service.list(query);
  }

  @Roles('administration')
  @Get('export')
  async exportList(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: EquipmentListQuery & { format?: string },
    @Res() res: BinaryResponse,
  ) {
    await this.access.require(user, 'export:read');
    const format: ExportFormat = query.format === 'pdf' ? 'pdf' : 'xlsx';
    const file = await this.exportsService.exportEquipment(query, format);
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.send(file.buffer);
  }

  @Roles('administration')
  @Post()
  async create(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) {
    const actor = await this.access.require(user, 'equipment:write');
    return this.service.create(body, actor.personId);
  }

  @Roles(...ALL_ROLES)
  @Get(':id')
  async getById(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    await this.access.require(user, 'equipment:read');
    return this.service.getById(id);
  }

  @Roles('administration')
  @Patch(':id')
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const actor = await this.access.require(user, 'equipment:write');
    return this.service.update(id, body, actor.personId);
  }

  @Roles('administration')
  @Delete(':id')
  async archive(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    const actor = await this.access.require(user, 'equipment:write');
    return this.service.archive(id, actor.personId);
  }

  @Roles('administration')
  @Post(':id/restore')
  async restore(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    const actor = await this.access.require(user, 'equipment:write');
    return this.service.restore(id, actor.personId);
  }

  @Roles('administration')
  @Post(':id/assign')
  async assign(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const actor = await this.access.require(user, 'equipment:assign');
    return this.service.assign(id, body, actor.personId);
  }

  @Roles(...ALL_ROLES)
  @Get(':id/history')
  async history(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    await this.access.require(user, 'equipment:history');
    return this.service.history(id);
  }

  @Roles('administration')
  @Get(':id/history/export')
  async exportHistory(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Query('format') formatParam: string | undefined,
    @Res() res: BinaryResponse,
  ) {
    await this.access.require(user, 'export:read');
    const format: ExportFormat = formatParam === 'pdf' ? 'pdf' : 'xlsx';
    const file = await this.exportsService.exportEquipmentHistory(id, format);
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.send(file.buffer);
  }

  @Roles('administration')
  @Get(':id/qr')
  async qr(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    await this.access.require(user, 'equipment:qr');
    const baseUrl = process.env['SHELL_BASE_URL'] ?? 'http://localhost:3000';
    return this.service.qrCode(id, baseUrl);
  }
}
