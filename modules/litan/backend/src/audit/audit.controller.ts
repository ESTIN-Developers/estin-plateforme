import { Controller, Get, Query } from '@nestjs/common';
import { CurrentUser, Roles, type AuthenticatedUser } from '@estin/identity-auth';
import { LitanAccessService } from '../common/litan-access.service.js';
import { AuditLogReadService, type AuditListQuery } from './audit-log.service.js';

@Controller('litan/audit')
export class AuditController {
  constructor(
    private readonly service: AuditLogReadService,
    private readonly access: LitanAccessService,
  ) {}

  @Roles('administration')
  @Get()
  async list(@CurrentUser() user: AuthenticatedUser, @Query() query: AuditListQuery) {
    await this.access.require(user, 'audit:read');
    return this.service.list(query);
  }
}
