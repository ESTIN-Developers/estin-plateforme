import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import type { RequestCaller } from '../common/caller.decorator.js';
import { PfeIrisErrorCode, pfeIrisError } from '../common/errors.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { isUuid } from '../subjects/subjects.types.js';
import {
  toNotificationResponse,
  type NotificationListQuery,
  type NotificationListResponse,
  type NotificationResponse,
} from './notifications.types.js';

export interface NotifyPayload {
  type: string;
  message: string;
  link?: string | null;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Enregistre des notifications in-app dans `pfe_iris.notifications`.
   * Volontairement tolérant aux pannes : une erreur d'écriture est journalisée
   * mais ne doit jamais annuler l'action métier déjà validée.
   */
  async notify(recipients: string | string[], payload: NotifyPayload): Promise<void> {
    const ids = Array.from(
      new Set((Array.isArray(recipients) ? recipients : [recipients]).map((id) => id.trim())),
    ).filter((id) => id.length > 0);
    if (ids.length === 0) return;

    try {
      await this.prisma.notification.createMany({
        data: ids.map((recipientId) => ({
          recipientId,
          type: payload.type,
          message: payload.message,
          link: payload.link ?? null,
        })),
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Échec de création de notification (${payload.type}) : ${reason}`);
    }
  }

  async list(
    caller: RequestCaller,
    query: NotificationListQuery,
  ): Promise<NotificationListResponse> {
    const where: Prisma.NotificationWhereInput = {
      recipientId: caller.user.personId,
      ...(query.unreadOnly ? { readAt: null } : {}),
    };
    const skip = (query.page - 1) * query.pageSize;

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.notification.count({ where }),
      this.prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.pageSize,
      }),
    ]);

    return {
      data: rows.map(toNotificationResponse),
      pagination: {
        page: query.page,
        pageSize: query.pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
      },
    };
  }

  async markRead(caller: RequestCaller, id: string): Promise<NotificationResponse> {
    if (!isUuid(id)) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        'Notification introuvable.',
      );
    }

    const existing = await this.prisma.notification.findUnique({ where: { id } });
    if (!existing || existing.recipientId !== caller.user.personId) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        'Notification introuvable.',
      );
    }

    if (existing.readAt !== null) {
      return toNotificationResponse(existing);
    }

    const updated = await this.prisma.notification.update({
      where: { id },
      data: { readAt: new Date() },
    });
    return toNotificationResponse(updated);
  }
}
