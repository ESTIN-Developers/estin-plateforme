'use client';

import type { ReactNode } from 'react';
import { apiPath } from '../lib/paths';
import type { Session } from '../lib/session';
import { useApi, type Resource } from '../lib/use-api';
import type { Inbox } from '../notifications/types';
import { ModuleNav } from './module-nav';
import { Forbidden, Loaded } from './page-states';
import styles from './ui.module.css';

const hasRole = (session: Session) => session.roles.length > 0;

/**
 * Cadre de toute page du module : lit la session, affiche la navigation et ne rend le contenu qu'aux
 * personnes admises par `allow` (par défaut : toute personne ayant un rôle).
 */
export function Screen({
  section,
  allow = hasRole,
  children,
}: {
  /** Section à marquer dans la navigation : `''`, `/sujets`, `/avis`. */
  section: string;
  allow?: (session: Session) => boolean;
  /** `inbox` : les avis, déjà lus pour le compteur de la navigation. */
  children: (session: Session, inbox: Resource<Inbox>) => ReactNode;
}) {
  const session = useApi<Session>('/api/v1/identity/me');
  const me = session.data;
  const inbox = useApi<Inbox>(me && hasRole(me) ? apiPath('/notifications') : null);
  return (
    <div className={styles.screen}>
      <ModuleNav session={me} current={section} unreadCount={inbox.data?.unreadCount ?? 0} />
      <Loaded resource={session}>
        {(person) => (allow(person) ? children(person, inbox) : <Forbidden />)}
      </Loaded>
    </div>
  );
}
