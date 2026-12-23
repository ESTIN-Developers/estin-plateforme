import {
  Body,
  Controller,
  Get,
  Inject,
  Injectable,
  Module,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser, Roles, type AuthenticatedUser } from '@estin/identity-auth';
import type {
  Notification as ContractNotification,
  NotificationCreate,
  NotificationPage,
} from '@estin/core-data-contracts';
import { ALL_ROLES, hasAnyRole } from '../common/auth.js';
import { currentAcademicYearId } from '../common/current-year.js';
import { assertPattern, forbidden, invalidFields, notFound } from '../common/errors.js';
import { nextEmailOutboxId, nextNotificationId } from '../common/ids.js';
import { paginate, QueryReader, toSearchParams } from '../common/query.js';
import { PayloadReader } from '../common/validation.js';
import { Prisma, type Notification as NotificationRow } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  ConsoleEmailTransport,
  EMAIL_TRANSPORT,
  type EmailTransport,
} from './email-transport.js';

const NOTIFICATION_ID_PATTERN = /^not-[0-9]{4}$/;
const NOTIFICATION_FIELDS = ['recipientId', 'type', 'title', 'body', 'metadata'] as const;

/** Rôles autorisés à envoyer une notification (le destinataire est validé en service). */
const SENDER_ROLES = ['teacher', 'department-head', 'administration'] as const;

/** Ligne Prisma → notification du contrat. `metadata` est omis quand absent (jamais `null`). */
function mapNotification(row: NotificationRow): ContractNotification {
  return {
    id: row.id,
    recipientId: row.recipientId,
    senderId: row.senderId,
    type: row.type,
    title: row.title,
    body: row.body,
    ...(row.metadata === null || row.metadata === undefined
      ? {}
      : { metadata: row.metadata as unknown as Record<string, unknown> }),
    readAt: row.readAt === null ? null : row.readAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(EMAIL_TRANSPORT) private readonly emailTransport: EmailTransport,
  ) {}

  /** Notifications de l'appelant uniquement, de la plus récente à la plus ancienne. */
  async list(search: URLSearchParams, user: AuthenticatedUser): Promise<NotificationPage> {
    const reader = new QueryReader(search, ['page', 'pageSize']);
    const page = reader.page();
    const pageSize = reader.pageSize();

    const rows = await this.prisma.notification.findMany({
      where: { recipientId: user.personId },
      orderBy: { createdAt: 'desc' },
    });

    return paginate(rows.map(mapNotification), page, pageSize);
  }

  /** Marque une notification comme lue (idempotent) ; `404` si inconnue ou non destinataire. */
  async markRead(notificationId: string, user: AuthenticatedUser): Promise<ContractNotification> {
    assertPattern(notificationId, NOTIFICATION_ID_PATTERN, 'path.notificationId');
    const existing = await this.prisma.notification.findUnique({ where: { id: notificationId } });
    if (existing === null || existing.recipientId !== user.personId) {
      notFound(notificationId);
    }
    const updated =
      existing.readAt === null
        ? await this.prisma.notification.update({
            where: { id: notificationId },
            data: { readAt: new Date() },
          })
        : existing;
    return mapNotification(updated);
  }

  /**
   * Envoie une notification in-app. `administration` notifie tout destinataire ; `teacher` et
   * `department-head` ne notifient que les destinataires de leur département.
   */
  async create(body: unknown, user: AuthenticatedUser): Promise<ContractNotification> {
    const input = this.parseBody(body);

    const recipientDepartment = await this.findRecipientDepartment(input.recipientId);
    if (recipientDepartment === null) {
      invalidFields([
        { path: 'recipientId', rule: 'NOT_ALLOWED', message: 'Destinataire inconnu.' },
      ]);
    }
    if (!hasAnyRole(user, ['administration']) && recipientDepartment !== user.departmentId) {
      forbidden(SENDER_ROLES);
    }

    const notificationId = await this.prisma.$transaction(async (tx) => {
      const id = await nextNotificationId(tx);
      await tx.notification.create({
        data: {
          id,
          recipientId: input.recipientId,
          senderId: user.personId,
          type: input.type,
          title: input.title,
          body: input.body,
          ...(input.metadata === undefined
            ? {}
            : { metadata: input.metadata as unknown as Prisma.InputJsonValue }),
        },
      });
      // File d'attente e-mail : jamais bloquant, traité par un transport différé.
      const emailId = await nextEmailOutboxId(tx);
      await tx.emailOutbox.create({
        data: {
          id: emailId,
          recipientId: input.recipientId,
          subject: input.title,
          body: input.body,
        },
      });
      return id;
    });

    await this.emailTransport.send({
      recipientId: input.recipientId,
      subject: input.title,
      body: input.body,
    });

    const created = await this.prisma.notification.findUnique({
      where: { id: notificationId },
    });
    if (created === null) {
      notFound(notificationId);
    }
    return mapNotification(created);
  }

  private parseBody(body: unknown): NotificationCreate {
    const reader = new PayloadReader(body, NOTIFICATION_FIELDS);
    const recipientId = reader.requiredString('recipientId', { maxLength: 40 });
    const type = reader.requiredString('type', { maxLength: 50 });
    const title = reader.requiredString('title', { maxLength: 200 });
    const notificationBody = reader.requiredString('body', { maxLength: 4000 });
    const metadata = reader.jsonObject('metadata');
    reader.finish();
    return {
      recipientId,
      type,
      title,
      body: notificationBody,
      ...(metadata === undefined ? {} : { metadata }),
    };
  }

  /**
   * Département du destinataire : celui de la fiche enseignant, ou celui de l'inscription de
   * l'année en cours pour un étudiant. `null` si le compte est inconnu (ou administration).
   */
  private async findRecipientDepartment(recipientId: string): Promise<string | null> {
    const teacher = await this.prisma.teacher.findUnique({
      where: { id: recipientId },
      select: { departmentId: true },
    });
    if (teacher !== null) {
      return teacher.departmentId;
    }

    const yearId = await currentAcademicYearId(this.prisma);
    const student = await this.prisma.student.findUnique({
      where: { id: recipientId },
      select: {
        enrollments: {
          where: { academicYearId: yearId },
          take: 1,
          select: { cohort: { select: { departmentId: true } } },
        },
      },
    });
    if (student !== null && student.enrollments.length > 0) {
      return student.enrollments[0]?.cohort.departmentId ?? null;
    }
    return null;
  }
}

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly service: NotificationsService) {}

  @Roles(...ALL_ROLES)
  @Get()
  list(
    @Query() query: Record<string, string | string[] | undefined>,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<NotificationPage> {
    return this.service.list(toSearchParams(query), user);
  }

  @Roles(...SENDER_ROLES)
  @Post()
  create(@Body() body: unknown, @CurrentUser() user: AuthenticatedUser): Promise<ContractNotification> {
    return this.service.create(body, user);
  }

  @Roles(...ALL_ROLES)
  @Patch(':notificationId/read')
  markRead(
    @Param('notificationId') notificationId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ContractNotification> {
    return this.service.markRead(notificationId, user);
  }
}

@Module({
  controllers: [NotificationsController],
  providers: [
    NotificationsService,
    { provide: EMAIL_TRANSPORT, useClass: ConsoleEmailTransport },
  ],
})
export class NotificationsModule {}
