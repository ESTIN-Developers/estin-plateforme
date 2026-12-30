import { Controller, Get, Param, Patch, Query } from '@nestjs/common';
import { Roles } from '@estin/identity-auth';
import { Caller, type RequestCaller } from '../common/caller.decorator.js';
import { NotificationsService } from './notifications.service.js';
import {
  parseNotificationListQuery,
  type NotificationListResponse,
  type NotificationResponse,
} from './notifications.types.js';

/** Routes de notifications in-app (`/api/v1/pfe-iris/notifications`). */
@Controller('pfe-iris/notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @Roles('student', 'teacher', 'department-head', 'administration')
  list(
    @Caller() caller: RequestCaller,
    @Query() query: Record<string, unknown>,
  ): Promise<NotificationListResponse> {
    return this.notifications.list(caller, parseNotificationListQuery(query));
  }

  @Patch(':id/read')
  @Roles('student', 'teacher', 'department-head', 'administration')
  markRead(
    @Caller() caller: RequestCaller,
    @Param('id') id: string,
  ): Promise<NotificationResponse> {
    return this.notifications.markRead(caller, id);
  }
}
