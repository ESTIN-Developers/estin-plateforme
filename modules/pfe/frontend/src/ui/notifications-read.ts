/**
 * Avis marqués comme lus, annoncés à la coque (N3-1). Le nombre de non-lus de l'en-tête est rendu
 * par l'application web avec la page ; la page des avis, elle, marque les avis comme lus sans
 * recharger la page. Après chaque marquage réussi, elle émet cet événement sur `window` ; le lien
 * « Avis » de l'en-tête l'écoute (`useUnreadNotifications`) et met son nombre à jour. Le kit reste
 * indépendant de Next : un simple événement du navigateur, sans routeur ni rechargement.
 *
 * Fichier sans crochet React : il peut être importé partout, composants serveur compris.
 */

/** Nom de l'événement (`CustomEvent<NotificationsReadDetail>` émis sur `window`). */
export const NOTIFICATIONS_READ_EVENT = 'pfe:notifications-read';

/** Détail de l'événement : nombre d'avis marqués comme lus à l'instant, ou `all` (tous). */
export interface NotificationsReadDetail {
  marked: number | 'all';
}

/** Annonce à la coque des avis marqués comme lus (après la réponse de l'API, jamais avant). */
export function announceNotificationsRead(marked: number | 'all'): void {
  window.dispatchEvent(
    new CustomEvent<NotificationsReadDetail>(NOTIFICATIONS_READ_EVENT, { detail: { marked } }),
  );
}

/**
 * Non-lus après une annonce : `0` après « tous », sinon diminués du nombre marqué (jamais
 * négatifs). Un nombre inconnu (compteurs indisponibles) reste inconnu ; une annonce sans détail
 * valable ne change rien.
 */
export function unreadAfterRead(
  unread: number | undefined,
  detail: NotificationsReadDetail | null | undefined,
): number | undefined {
  if (unread === undefined || !detail) return unread;
  if (detail.marked === 'all') return 0;
  if (!Number.isInteger(detail.marked) || detail.marked < 0) return unread;
  return Math.max(0, unread - detail.marked);
}
