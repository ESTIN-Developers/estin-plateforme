import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { webConfig } from '../../auth/config';
import { currentSession } from '../../auth/server-session';
import { spaceOf, userOf } from '../../auth/user';
import { loadCounters } from '../../frame/counters';
import { Espace } from '../../frame/espace';
import { menuFor, unreadCount } from '../../frame/menu';
import { REQUESTED_PATH_HEADER, loginPath } from '../../frame/requested-path';

/**
 * Pages du module : la coquille de l'espace du rôle le plus élevé (administration > enseignant >
 * étudiant, comme le tableau de bord de l'API), avec les nombres du menu. Sans session (le proxy
 * l'a normalement déjà renvoyé vers la connexion) : connexion, puis retour à la page demandée (chemin
 * passé par le proxy) ; sans rôle PFE : accès refusé.
 */
export default async function PfeLayout({ children }: { children: ReactNode }) {
  const session = await currentSession();
  if (!session) redirect(loginPath((await headers()).get(REQUESTED_PATH_HEADER)));

  const user = userOf(session);
  const space = spaceOf(user.roles);
  if (!space) redirect('/acces-refuse');

  const counters = await loadCounters(webConfig().apiUrl, session.accessToken);
  return (
    <Espace
      space={space}
      user={user}
      menu={menuFor(space, counters)}
      unread={unreadCount(counters)}
    >
      {children}
    </Espace>
  );
}
