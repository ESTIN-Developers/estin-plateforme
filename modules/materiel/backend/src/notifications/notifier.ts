import { Injectable } from '@nestjs/common';
import type { Db } from '../database/materiel-prisma.service.js';
import type { NotificationType } from '../generated/prisma/enums.js';
import { LEAD_ROLES } from '../lab/lab-roles.js';

export interface Notice {
  type: NotificationType;
  /** Désignation de l'objet concerné ; jamais un nom de personne. */
  subject: string;
  /** Nouveau statut, pour les avis de suivi. */
  status?: string;
  targetId: string;
  /** Empêche un second avis identique au même destinataire (rappels). */
  dedupeKey?: string;
}

/**
 * Envoi des avis du module. Les services ne connaissent que cette interface : le jour où le service
 * d'avis de la plateforme est branché, seule l'implémentation fournie par MaterielModule change.
 */
export abstract class Notifier {
  abstract notify(db: Db, recipientIds: string[], notice: Notice): Promise<void>;

  /** Administrateurs et responsables actifs, sauf l'auteur de l'action. */
  async notifyLeads(db: Db, notice: Notice, exceptId?: string): Promise<void> {
    const leads = await db.member.findMany({
      where: { active: true, role: { in: LEAD_ROLES } },
      select: { personId: true },
    });
    await this.notify(
      db,
      leads.map((lead) => lead.personId).filter((id) => id !== exceptId),
      notice,
    );
  }
}

/** Avis gardés dans la table `notifications` du module. */
@Injectable()
export class DatabaseNotifier extends Notifier {
  async notify(db: Db, recipientIds: string[], notice: Notice): Promise<void> {
    if (recipientIds.length === 0) return;
    const { dedupeKey, ...data } = notice;
    await db.notification.createMany({
      data: recipientIds.map((recipientId) => ({
        ...data,
        recipientId,
        dedupeKey: dedupeKey ? `${dedupeKey}:${recipientId}` : null,
      })),
      skipDuplicates: true,
    });
  }
}
