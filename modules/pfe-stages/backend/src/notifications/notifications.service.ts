import { Injectable } from '@nestjs/common';
import type { Caller } from '../common/caller.js';
import { Clock } from '../common/clock.js';
import { assertUuid, notFound } from '../common/errors.js';
import { PrismaService, type Tx } from '../database/prisma.service.js';

/** Types d'avis. Tous portent `subjectId` et `title` (le sujet), plus les paramètres indiqués. */
export const NOTIFICATION_TYPES = [
  'subject_approved',
  /** `reason` */
  'subject_rejected',
  /** `reason` */
  'subject_changes_requested',
  /** `applicationId`, `studentId` */
  'application_received',
  'application_accepted',
  /** `reason` ou `autoReason` */
  'application_rejected',
  /** `reason` */
  'assignment_cancelled',
  /** `reason`, `previousTitle` */
  'assignment_changed',
  /** `document`, `uploadedBy` */
  'document_uploaded',
  /** Rappel de la scolarité : `assignmentId`, `studentId`, `documents` (séparés par des virgules) */
  'documents_expected',
  /** Convocation : `defenseId`, `startsAt`, `endsAt`, `roomId`, `role` (student, supervisor, president, member) */
  'defense_scheduled',
  /** Idem, plus `previousStartsAt` et `previousRoomId` */
  'defense_rescheduled',
  'defense_unscheduled',
  /** `defenseId`, `uploadedBy` */
  'defense_report_uploaded',
  /** `internshipId`, `organization` */
  'internship_approved',
  /** Idem, plus `reason` */
  'internship_rejected',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface NewNotification {
  recipientId: string;
  type: NotificationType;
  params: Record<string, string>;
  /** Page à ouvrir, relative au module : `/sujets/<id>`. */
  link: string;
}

export interface NotificationView {
  id: string;
  type: string;
  params: Record<string, string>;
  link: string;
  read: boolean;
  createdAt: string;
}

/** À appeler dans la transaction de l'action qui cause l'avis. */
export async function notify(tx: Tx, notification: NewNotification): Promise<void> {
  await tx.notification.create({ data: notification });
}

const MAX_LISTED = 50;
const UNKNOWN = "Cet avis n'existe pas ou est déjà lu.";

/** Avis de la personne connectée ; elle ne voit et ne modifie que les siens. */
@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {}

  async inbox({ personId }: Caller): Promise<{ items: NotificationView[]; unreadCount: number }> {
    const [rows, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where: { recipientId: personId },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        take: MAX_LISTED,
      }),
      this.prisma.notification.count({ where: { recipientId: personId, readAt: null } }),
    ]);
    const items = rows.map((row) => ({
      id: row.id,
      type: row.type,
      params: row.params as Record<string, string>,
      link: row.link,
      read: row.readAt !== null,
      createdAt: row.createdAt.toISOString(),
    }));
    return { items, unreadCount };
  }

  async markRead({ personId }: Caller, id: string): Promise<void> {
    assertUuid(id, UNKNOWN);
    const { count } = await this.prisma.notification.updateMany({
      where: { id, recipientId: personId, readAt: null },
      data: { readAt: this.clock.now() },
    });
    if (count === 0) throw notFound(UNKNOWN);
  }

  async markAllRead({ personId }: Caller): Promise<void> {
    await this.prisma.notification.updateMany({
      where: { recipientId: personId, readAt: null },
      data: { readAt: this.clock.now() },
    });
  }
}
