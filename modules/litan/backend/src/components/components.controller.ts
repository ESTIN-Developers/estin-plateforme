import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Res } from '@nestjs/common';
import { CurrentUser, Roles, type AuthenticatedUser } from '@estin/identity-auth';
import { LitanAccessService } from '../common/litan-access.service.js';
import { ExportsService, type ExportFormat } from '../exports/exports.service.js';
import { ComponentsService } from './components.service.js';

interface BinaryResponse {
  setHeader(name: string, value: string): unknown;
  send(body: Buffer): unknown;
}

const ALL_ROLES = ['student', 'teacher', 'department-head', 'administration'] as const;

@Controller('litan/components')
export class ComponentsController {
  constructor(
    private readonly service: ComponentsService,
    private readonly exportsService: ExportsService,
    private readonly access: LitanAccessService,
  ) {}

  @Roles(...ALL_ROLES)
  @Get()
  async list(@CurrentUser() user: AuthenticatedUser, @Query('lowStockOnly') lowStockOnly?: string) {
    await this.access.require(user, 'stock:read');
    return { items: await this.service.list(lowStockOnly === 'true') };
  }

  @Roles('administration')
  @Get('export')
  async exportList(
    @CurrentUser() user: AuthenticatedUser,
    @Query('format') formatParam: string | undefined,
    @Res() res: BinaryResponse,
  ) {
    await this.access.require(user, 'export:read');
    const format: ExportFormat = formatParam === 'pdf' ? 'pdf' : 'xlsx';
    const file = await this.exportsService.exportComponents(format);
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.send(file.buffer);
  }

  @Roles('administration')
  @Post()
  async create(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) {
    const actor = await this.access.require(user, 'stock:write');
    return this.service.create(body, actor.personId);
  }

  @Roles('administration')
  @Patch(':id')
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const actor = await this.access.require(user, 'stock:write');
    return this.service.update(id, body, actor.personId);
  }

  @Roles('administration')
  @Delete(':id')
  async remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    const actor = await this.access.require(user, 'stock:write');
    return this.service.remove(id, actor.personId);
  }

  @Roles(...ALL_ROLES)
  @Get(':id/movements')
  async listMovements(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    await this.access.require(user, 'stock:read');
    return { items: await this.service.listMovements(id) };
  }

  @Roles('administration')
  @Post(':id/movements')
  async recordMovement(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const actor = await this.access.require(user, 'stock:write');
    return this.service.recordMovement(id, body, actor.personId);
  }
}
