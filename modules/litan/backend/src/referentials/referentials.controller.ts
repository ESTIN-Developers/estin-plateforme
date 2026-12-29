import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser, Roles, type AuthenticatedUser } from '@estin/identity-auth';
import { LitanAccessService } from '../common/litan-access.service.js';
import { ReferentialsService } from './referentials.service.js';

const ALL_ROLES = ['student', 'teacher', 'department-head', 'administration'] as const;

@Controller('litan')
export class ReferentialsController {
  constructor(
    private readonly service: ReferentialsService,
    private readonly access: LitanAccessService,
  ) {}

  // ---------- Catégories ----------

  @Roles(...ALL_ROLES)
  @Get('categories')
  async listCategories(
    @CurrentUser() user: AuthenticatedUser,
    @Query('includeArchived') includeArchived?: string,
  ) {
    await this.access.require(user, 'equipment:read');
    return { items: await this.service.listCategories(includeArchived === 'true') };
  }

  @Roles('administration')
  @Post('categories')
  async createCategory(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) {
    const actor = await this.access.require(user, 'equipment:write');
    return this.service.createCategory(body, actor.personId);
  }

  @Roles('administration')
  @Patch('categories/:id')
  async updateCategory(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const actor = await this.access.require(user, 'equipment:write');
    return this.service.updateCategory(id, body, actor.personId);
  }

  @Roles('administration')
  @Delete('categories/:id')
  async deleteCategory(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    const actor = await this.access.require(user, 'equipment:write');
    return this.service.deleteCategory(id, actor.personId);
  }

  // ---------- Emplacements ----------

  @Roles(...ALL_ROLES)
  @Get('locations')
  async listLocations(
    @CurrentUser() user: AuthenticatedUser,
    @Query('includeArchived') includeArchived?: string,
  ) {
    await this.access.require(user, 'equipment:read');
    return { items: await this.service.listLocations(includeArchived === 'true') };
  }

  @Roles('administration')
  @Post('locations')
  async createLocation(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) {
    const actor = await this.access.require(user, 'equipment:write');
    return this.service.createLocation(body, actor.personId);
  }

  @Roles('administration')
  @Post('locations/sync-estin')
  async syncEstinRooms(@CurrentUser() user: AuthenticatedUser) {
    const actor = await this.access.require(user, 'equipment:write');
    return this.service.syncEstinRooms(actor.personId);
  }

  @Roles('administration')
  @Patch('locations/:id')
  async updateLocation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const actor = await this.access.require(user, 'equipment:write');
    return this.service.updateLocation(id, body, actor.personId);
  }

  @Roles('administration')
  @Delete('locations/:id')
  async deleteLocation(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    const actor = await this.access.require(user, 'equipment:write');
    return this.service.deleteLocation(id, actor.personId);
  }

  // ---------- Fournisseurs ----------

  @Roles(...ALL_ROLES)
  @Get('suppliers')
  async listSuppliers(
    @CurrentUser() user: AuthenticatedUser,
    @Query('includeArchived') includeArchived?: string,
  ) {
    await this.access.require(user, 'equipment:read');
    return { items: await this.service.listSuppliers(includeArchived === 'true') };
  }

  @Roles('administration')
  @Post('suppliers')
  async createSupplier(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) {
    const actor = await this.access.require(user, 'equipment:write');
    return this.service.createSupplier(body, actor.personId);
  }

  @Roles('administration')
  @Patch('suppliers/:id')
  async updateSupplier(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const actor = await this.access.require(user, 'equipment:write');
    return this.service.updateSupplier(id, body, actor.personId);
  }

  @Roles('administration')
  @Delete('suppliers/:id')
  async deleteSupplier(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    const actor = await this.access.require(user, 'equipment:write');
    return this.service.deleteSupplier(id, actor.personId);
  }

  // ---------- Équipes ----------

  @Roles(...ALL_ROLES)
  @Get('teams')
  async listTeams(
    @CurrentUser() user: AuthenticatedUser,
    @Query('includeArchived') includeArchived?: string,
  ) {
    await this.access.require(user, 'equipment:read');
    return { items: await this.service.listTeams(includeArchived === 'true') };
  }

  @Roles('administration')
  @Post('teams')
  async createTeam(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) {
    const actor = await this.access.require(user, 'equipment:write');
    return this.service.createTeam(body, actor.personId);
  }

  @Roles('administration')
  @Patch('teams/:id')
  async updateTeam(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const actor = await this.access.require(user, 'equipment:write');
    return this.service.updateTeam(id, body, actor.personId);
  }

  @Roles('administration')
  @Delete('teams/:id')
  async deleteTeam(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    const actor = await this.access.require(user, 'equipment:write');
    return this.service.deleteTeam(id, actor.personId);
  }
}
