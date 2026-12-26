import { Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { Roles } from '@estin/identity-auth';
import { CurrentCaller, type Caller } from '../common/caller.js';
import { NotificationsService } from './notifications.service.js';

@Roles('student', 'teacher', 'department-head', 'administration')
@Controller('pfe-stages/notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  inbox(@CurrentCaller() caller: Caller) {
    return this.notifications.inbox(caller);
  }

  @Post('read')
  @HttpCode(204)
  markAllRead(@CurrentCaller() caller: Caller) {
    return this.notifications.markAllRead(caller);
  }

  @Post(':id/read')
  @HttpCode(204)
  markRead(@CurrentCaller() caller: Caller, @Param('id') id: string) {
    return this.notifications.markRead(caller, id);
  }
}
