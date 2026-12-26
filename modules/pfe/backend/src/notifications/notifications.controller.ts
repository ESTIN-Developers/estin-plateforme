import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import { CurrentUser, Roles, type AuthenticatedUser } from '@estin/identity-auth';
import { toActor } from '../common/current-actor.js';
import { BodyPipe, QueryPipe } from '../common/validation.js';
import {
  NOTIFICATION_QUERY_RULES,
  NOTIFICATION_SETTINGS_RULES,
  notificationIdPipe,
  type NotificationPage,
  type NotificationQuery,
  type NotificationSettingsInput,
  type NotificationSettingsView,
} from './notifications.dto.js';
import { NotificationsService } from './notifications.service.js';

/**
 * Avis et réglages des avis (tag `notifications` du contrat ; anciens
 * code:apps/api/src/core/notification/notification.controller.ts et
 * code:apps/api/src/core/mail/courriel.controller.ts). Les avis sont toujours ceux de l'acteur
 * (identité du jeton). Les chemins fixes (`read`, `settings`) sont déclarés avant
 * `:notificationId/read`.
 */
@Controller('pfe/notifications')
export class NotificationsController {
  constructor(@Inject(NotificationsService) private readonly notifications: NotificationsService) {}

  /** listNotifications */
  @Roles('student', 'teacher', 'department-head', 'administration')
  @Get()
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new QueryPipe(NOTIFICATION_QUERY_RULES)) query: NotificationQuery,
  ): Promise<NotificationPage> {
    return this.notifications.list(toActor(user), query);
  }

  /** markAllNotificationsRead */
  @Roles('student', 'teacher', 'department-head', 'administration')
  @Post('read')
  @HttpCode(204)
  async markAllRead(@CurrentUser() user: AuthenticatedUser): Promise<void> {
    await this.notifications.markAllRead(toActor(user));
  }

  /** getNotificationSettings */
  @Roles('administration')
  @Get('settings')
  getSettings(): Promise<NotificationSettingsView> {
    return this.notifications.getSettings();
  }

  /** updateNotificationSettings */
  @Roles('administration')
  @Put('settings')
  updateSettings(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new BodyPipe(NOTIFICATION_SETTINGS_RULES)) input: NotificationSettingsInput,
  ): Promise<NotificationSettingsView> {
    return this.notifications.updateSettings(toActor(user), input);
  }

  /** markNotificationRead : seulement un avis de l'acteur (sinon 404). */
  @Roles('student', 'teacher', 'department-head', 'administration')
  @Post(':notificationId/read')
  @HttpCode(204)
  async markRead(
    @CurrentUser() user: AuthenticatedUser,
    @Param('notificationId', notificationIdPipe()) id: number,
  ): Promise<void> {
    await this.notifications.markRead(toActor(user), id);
  }
}
