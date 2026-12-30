import { Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { pageRule, skipTake, toPage, type Page } from '../common/pagination.js';
import { notFound } from '../common/errors.js';
import { IdPipe, QueryPipe } from '../common/validation.js';
import { MaterielPrismaService } from '../database/materiel-prisma.service.js';
import type { Notification } from '../generated/prisma/client.js';
import { Allow, LabController, Me, type CurrentLabMember } from '../lab/decorators.js';

type NotificationView = Pick<
  Notification,
  'id' | 'type' | 'subject' | 'status' | 'targetId' | 'readAt' | 'createdAt'
>;

/** Avis de la personne connectée, et d'elle seule. */
@LabController('materiel/notifications')
export class NotificationsController {
  constructor(private readonly prisma: MaterielPrismaService) {}

  @Allow('member')
  @Get()
  async list(
    @Me() me: CurrentLabMember,
    @Query(new QueryPipe<{ page?: number | undefined }>({ page: pageRule }, ['page']))
    { page }: { page?: number | undefined },
  ): Promise<Page<NotificationView> & { unread: number }> {
    const where = { recipientId: me.personId };
    const [items, total, unread] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        omit: { recipientId: true, dedupeKey: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...skipTake(page),
      }),
      this.prisma.notification.count({ where }),
      this.prisma.notification.count({ where: { ...where, readAt: null } }),
    ]);
    return { ...toPage(items, total, page), unread };
  }

  @Allow('member')
  @HttpCode(204)
  @Post('read')
  async readAll(@Me() me: CurrentLabMember): Promise<void> {
    await this.prisma.notification.updateMany({
      where: { recipientId: me.personId, readAt: null },
      data: { readAt: new Date() },
    });
  }

  @Allow('member')
  @HttpCode(204)
  @Post(':id/read')
  async readOne(@Me() me: CurrentLabMember, @Param('id', IdPipe) id: string): Promise<void> {
    const own = { id, recipientId: me.personId };
    if (!(await this.prisma.notification.findFirst({ where: own, select: { id: true } }))) {
      throw notFound("Cet avis n'existe pas.");
    }
    await this.prisma.notification.updateMany({
      where: { ...own, readAt: null },
      data: { readAt: new Date() },
    });
  }
}
