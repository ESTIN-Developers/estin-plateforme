import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser, Roles, type AuthenticatedUser } from '@estin/identity-auth';
import { LitanAccessService } from '../common/litan-access.service.js';
import { MembersService } from './members.service.js';

@Controller('litan/members')
export class MembersController {
  constructor(
    private readonly service: MembersService,
    private readonly access: LitanAccessService,
  ) {}

  @Roles('administration')
  @Get()
  async list(@CurrentUser() user: AuthenticatedUser) {
    await this.access.require(user, 'member:manage');
    return { items: await this.service.list() };
  }

  @Roles('administration')
  @Get('directory')
  async searchDirectory(@CurrentUser() user: AuthenticatedUser, @Query('q') q = '') {
    await this.access.require(user, 'member:manage');
    return { items: await this.service.searchDirectory(q) };
  }

  @Roles('administration')
  @Post()
  async upsert(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) {
    const actor = await this.access.require(user, 'member:manage');
    return this.service.upsert(body, actor.personId);
  }

  @Roles('administration')
  @Patch(':personId')
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('personId') personId: string,
    @Body() body: unknown,
  ) {
    const actor = await this.access.require(user, 'member:manage');
    return this.service.update(personId, body, actor.personId);
  }
}
