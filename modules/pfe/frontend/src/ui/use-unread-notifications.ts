'use client';

import { useEffect, useState } from 'react';
import {
  NOTIFICATIONS_READ_EVENT,
  unreadAfterRead,
  type NotificationsReadDetail,
} from './notifications-read';

/**
 * Nombre d'avis non lus affiché par la coque (lien « Avis » de l'en-tête) : celui rendu par le
 * serveur (`initial`), puis suivi des avis marqués comme lus sur la page des avis, sans
 * rechargement (N3-1, `NOTIFICATIONS_READ_EVENT`). Un nouveau nombre du serveur remplace le suivi.
 */
export function useUnreadNotifications(initial: number | undefined): number | undefined {
  const [tracked, setTracked] = useState({ initial, unread: initial });
  // Nouveau nombre du serveur : il remplace le suivi (ajustement pendant le rendu, sans effet).
  if (tracked.initial !== initial) setTracked({ initial, unread: initial });

  useEffect(() => {
    const onRead = (event: Event) => {
      const { detail } = event as CustomEvent<NotificationsReadDetail | null>;
      setTracked((current) => ({ ...current, unread: unreadAfterRead(current.unread, detail) }));
    };
    window.addEventListener(NOTIFICATIONS_READ_EVENT, onRead);
    return () => window.removeEventListener(NOTIFICATIONS_READ_EVENT, onRead);
  }, []);

  return tracked.initial === initial ? tracked.unread : initial;
}
