import { Injectable, Logger } from '@nestjs/common';

/**
 * Transport d'e-mails différé (ADR-0010).
 *
 * Le noyau ne bloque jamais une requête sur l'envoi d'un e-mail : la notification est déposée dans
 * la table `email_outbox`, puis un transport est chargé de l'acheminer. Ici, seule une
 * implémentation **console** est fournie (aucune dépendance, aucun SMTP) ; le SMTP réel est hors
 * périmètre du noyau et relève d'une équipe d'hébergement.
 */

/** Message d'e-mail prêt à l'envoi. */
export interface EmailMessage {
  readonly recipientId: string;
  readonly subject: string;
  readonly body: string;
}

/** Contrat d'un transport d'e-mails, substituable (console, SMTP…). */
export interface EmailTransport {
  send(message: EmailMessage): Promise<void>;
}

/** Jeton d'injection du transport (interface, donc injection par jeton plutôt que par classe). */
export const EMAIL_TRANSPORT = Symbol('EMAIL_TRANSPORT');

/** Implémentation console : journalise l'e-mail sans jamais l'envoyer. */
@Injectable()
export class ConsoleEmailTransport implements EmailTransport {
  private readonly logger = new Logger(ConsoleEmailTransport.name);

  async send(message: EmailMessage): Promise<void> {
    this.logger.log(`E-mail différé → ${message.recipientId} : ${message.subject}`);
  }
}
