import { Inject, Injectable } from '@nestjs/common';
import { ErrorCode } from '@estin/shell-errors';
import { ApiException } from '@estin/shell-nest';
import { ActivityLogService, type PfeDb } from '../activity-log/activity-log.service.js';
import type { Actor } from '../common/current-actor.js';
import { PfePrismaService } from '../database/pfe-prisma.service.js';
import type { Notification } from '../generated/prisma/client.js';
import {
  ALWAYS_SENT_EVENTS,
  NOTIFICATION_SETTING_EVENTS,
  type NotificationEvent,
  type NotificationSettingEvent,
  type NotificationPage,
  type NotificationQuery,
  type NotificationSettingsInput,
  type NotificationSettingsView,
  type NotificationView,
} from './notifications.dto.js';

export type { NotificationEvent } from './notifications.dto.js';

/**
 * Avis à déposer pour une personne (`etu-…`, `ens-…`, `adm-…`). `text` : en français, écrit par le
 * domaine à partir de l'événement, sans nom de personne (cotes, dates et motifs seulement) ; `link` :
 * chemin de la page du module (`/pfe/…`).
 */
export interface Notice {
  personId: string;
  event: NotificationEvent;
  text: string;
  link?: string;
}

/** Choix de chaque événement réglable : donne lieu à un avis ou non. */
type EventChoices = Record<NotificationSettingEvent, boolean>;

/** Avis toujours déposés, quels que soient les réglages (R39 : rappel de pièce). */
const isAlwaysSent = (event: NotificationEvent): boolean =>
  (ALWAYS_SENT_EVENTS as readonly string[]).includes(event);

const NOT_FOUND = "Cet avis n'existe pas.";

/**
 * Avis affichés sur la plateforme (code:apps/api/src/core/notification/notification.service.ts :
 * `envoyer`, `lister`, `nonLues`, `marquerLues`) et leurs réglages (ancien
 * code:apps/api/src/core/mail/reglages-courriel.service.ts : `lire`, `enregistrer`), sans courriel :
 * les réglages, qui choisissaient les courriels, choisissent désormais les événements qui donnent
 * lieu à un avis. Chacun ne lit et ne marque que ses propres avis (identité du jeton).
 */
@Injectable()
export class NotificationsService {
  constructor(
    @Inject(PfePrismaService) private readonly prisma: PfePrismaService,
    @Inject(ActivityLogService) private readonly activityLog: ActivityLogService,
  ) {}

  /**
   * Dépose les avis, sauf ceux d'un événement réglable désactivé dans les réglages ; les avis que
   * la scolarité déclenche elle-même (rappel de pièce, R39) sont toujours déposés. À appeler dans la
   * transaction de l'opération (`db`) : un avis n'annonce jamais une opération annulée.
   */
  async send(notices: Notice[], db: PfeDb = this.prisma): Promise<void> {
    if (notices.length === 0) return;
    const gated = notices.some((notice) => !isAlwaysSent(notice.event));
    const choices = gated ? await this.choices(db) : null;
    const kept = notices.filter(
      (notice) => isAlwaysSent(notice.event) || choices?.[notice.event as NotificationSettingEvent],
    );
    if (kept.length === 0) return;
    await db.notification.createMany({
      data: kept.map((notice) => ({
        personId: notice.personId,
        evenement: notice.event,
        texte: notice.text,
        lien: notice.link ?? null,
      })),
    });
  }

  /** Avis non lus d'une personne (ancien `nonLues`), pour le compteur du menu. */
  unreadCount(personId: string): Promise<number> {
    return this.prisma.notification.count({ where: { personId, lue: false } });
  }

  /** Avis de l'acteur (ancien `lister`), les plus récents en premier. */
  async list(actor: Actor, query: NotificationQuery): Promise<NotificationPage> {
    const where = { personId: actor.personId };
    const [rows, totalItems] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.notification.count({ where }),
    ]);
    return {
      data: rows.map(toView),
      pagination: {
        page: query.page,
        pageSize: query.pageSize,
        totalItems,
        totalPages: Math.ceil(totalItems / query.pageSize),
      },
    };
  }

  /** Marque tous les avis de l'acteur comme lus (ancien `marquerLues`). */
  async markAllRead(actor: Actor): Promise<void> {
    await this.prisma.notification.updateMany({
      where: { personId: actor.personId, lue: false },
      data: { lue: true },
    });
  }

  /**
   * Marque un avis de l'acteur comme lu (déjà lu : sans effet). L'avis d'un autre est introuvable
   * pour lui : 404, comme un avis inconnu.
   */
  async markRead(actor: Actor, id: number): Promise<void> {
    const { count } = await this.prisma.notification.updateMany({
      where: { id, personId: actor.personId },
      data: { lue: true },
    });
    if (count === 0) {
      throw ApiException.fromCatalogue(ErrorCode.RESOURCE_NOT_FOUND, undefined, NOT_FOUND);
    }
  }

  /** Réglages des avis (ancien `lire`) : les 13 événements réglables, dans l'ordre. */
  async getSettings(): Promise<NotificationSettingsView> {
    return toSettingsView(await this.choices(this.prisma));
  }

  /**
   * Enregistre les choix (ancien `enregistrer`) : seuls les événements donnés changent, fusionnés
   * en une seule écriture sur la ligne unique (id = 1), si bien que deux enregistrements simultanés
   * ne perdent aucun choix ; opération inscrite au journal, dans la même transaction.
   */
  async updateSettings(
    actor: Actor,
    input: NotificationSettingsInput,
  ): Promise<NotificationSettingsView> {
    const patch = JSON.stringify(
      Object.fromEntries(input.events.map(({ key, enabled }) => [key, enabled])),
    );
    const choices = await this.prisma.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<{ evenements: unknown }[]>`
        INSERT INTO "pfe"."reglages_notification" ("id", "evenements", "updated_at")
        VALUES (1, ${patch}::jsonb, now())
        ON CONFLICT ("id") DO UPDATE SET
          "evenements" = CASE
              WHEN jsonb_typeof("pfe"."reglages_notification"."evenements") = 'object'
              THEN "pfe"."reglages_notification"."evenements"
              ELSE '{}'::jsonb
            END || EXCLUDED."evenements",
          "updated_at" = now()
        RETURNING "evenements"`;
      const saved = readChoices(row?.evenements);
      const enabled = Object.values(saved).filter(Boolean).length;
      await this.activityLog.write(
        {
          personId: actor.personId,
          category: 'PARAMETRE',
          action: 'Réglages des avis modifiés',
          object: 'Avis',
          detail: `${enabled} événements sur ${NOTIFICATION_SETTING_EVENTS.length} donnent lieu à un avis`,
        },
        tx,
      );
      return saved;
    });
    return toSettingsView(choices);
  }

  /** Choix enregistrés (ancien `lire`) ; sans réglage, ou réglage illisible : tous activés. */
  private async choices(db: PfeDb): Promise<EventChoices> {
    const row = await db.reglagesNotification.findUnique({ where: { id: 1 } });
    return readChoices(row?.evenements);
  }
}

/**
 * Choix de chaque événement réglable d'après la colonne `evenements` : un booléen enregistré, sinon
 * la valeur par défaut, activé (l'ancienne application déposait toujours l'avis ; ses valeurs par
 * défaut ne concernaient que le courriel). Les autres clés sont ignorées, y compris `RAPPEL_PIECE`
 * (toujours déposé, R39).
 */
function readChoices(stored: unknown): EventChoices {
  const saved =
    typeof stored === 'object' && stored !== null && !Array.isArray(stored)
      ? (stored as Record<string, unknown>)
      : {};
  return Object.fromEntries(
    NOTIFICATION_SETTING_EVENTS.map((key) => {
      const value = saved[key];
      return [key, typeof value === 'boolean' ? value : true];
    }),
  ) as EventChoices;
}

function toSettingsView(choices: EventChoices): NotificationSettingsView {
  return { events: NOTIFICATION_SETTING_EVENTS.map((key) => ({ key, enabled: choices[key] })) };
}

function toView(row: Notification): NotificationView {
  return {
    id: row.id,
    event: row.evenement,
    message: row.texte,
    link: row.lien,
    createdAt: row.createdAt.toISOString(),
    read: row.lue,
  };
}
