import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { CurrentUser, Roles, type AuthenticatedUser } from '@estin/identity-auth';
import { LitanAccessService } from '../common/litan-access.service.js';
import { LoansService } from './loans.service.js';

const ALL_ROLES = ['student', 'teacher', 'department-head', 'administration'] as const;

@Controller('litan/loans')
export class LoansController {
  constructor(
    private readonly service: LoansService,
    private readonly access: LitanAccessService,
  ) {}

  @Roles(...ALL_ROLES)
  @Get()
  async list(@CurrentUser() user: AuthenticatedUser, @Query('status') status?: string) {
    const actor = await this.access.require(user, 'loan:request');
    return { items: await this.service.list(actor, status) };
  }

  @Roles(...ALL_ROLES)
  @Post()
  async create(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) {
    const actor = await this.access.require(user, 'loan:request');
    return this.service.create(body, actor);
  }

  @Roles('department-head', 'administration')
  @Post(':id/approve')
  async approve(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    const actor = await this.access.require(user, 'loan:validate');
    return this.service.approve(id, actor);
  }

  @Roles('department-head', 'administration')
  @Post(':id/reject')
  async reject(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const actor = await this.access.require(user, 'loan:validate');
    return this.service.reject(id, body, actor);
  }

  @Roles('department-head', 'administration')
  @Post(':id/return')
  async returnLoan(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const actor = await this.access.require(user, 'loan:return');
    return this.service.returnLoan(id, body, actor);
  }
}
