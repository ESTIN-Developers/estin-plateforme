import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { CurrentUser, Roles, type AuthenticatedUser } from '@estin/identity-auth';
import { LitanAccessService } from '../common/litan-access.service.js';
import { RequestsService } from './requests.service.js';

const ALL_ROLES = ['student', 'teacher', 'department-head', 'administration'] as const;

@Controller('litan/requests')
export class RequestsController {
  constructor(
    private readonly service: RequestsService,
    private readonly access: LitanAccessService,
  ) {}

  @Roles(...ALL_ROLES)
  @Get()
  async list(@CurrentUser() user: AuthenticatedUser, @Query('status') status?: string) {
    const actor = await this.access.require(user, 'request:create');
    return { items: await this.service.list(actor, status) };
  }

  @Roles(...ALL_ROLES)
  @Post()
  async create(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) {
    const actor = await this.access.require(user, 'request:create');
    return this.service.create(body, actor);
  }

  @Roles('department-head', 'administration')
  @Post(':id/transition')
  async transition(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const actor = await this.access.require(user, 'request:transition');
    return this.service.transition(id, body, actor);
  }
}
