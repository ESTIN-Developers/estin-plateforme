import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { pageAllows } from '@estin/pfe-frontend/ui';
import { currentSession } from '../../../auth/server-session';
import { userOf } from '../../../auth/user';
import { ACCESS_DENIED_TITLE, PageAccessDenied } from '../../../frame/access-denied';
import { resolvePfePage } from '../../../module-pages';

interface RouteProps {
  params: Promise<{ path?: string[] }>;
}

/** Rôles de la personne connectée (jeton d'accès), comme pour son menu ; aucun sans session. */
async function currentRoles(): Promise<string[]> {
  const session = await currentSession();
  return session ? userOf(session).roles : [];
}

/**
 * Titre de l'onglet : celui de la page, « Accès refusé » pour la page d'un autre espace, ou « Page
 * introuvable » (comme la page qui répond).
 */
export async function generateMetadata({ params }: RouteProps): Promise<Metadata> {
  const match = resolvePfePage((await params).path);
  if (!match) return { title: 'Page introuvable' };
  if (!pageAllows(match.page, await currentRoles())) return { title: ACCESS_DENIED_TITLE };
  return { title: match.page.title };
}

/**
 * `/pfe/<chemin…>` : page déclarée par le manifeste du module, sinon page introuvable. Une page
 * réservée à d'autres rôles (`roles` du manifeste, N-1) n'est pas rendue : « Accès refusé » dans
 * l'espace de la personne, sans appel à l'API ni action.
 */
export default async function PfePage({ params }: RouteProps) {
  const match = resolvePfePage((await params).path);
  if (!match) notFound();
  if (!pageAllows(match.page, await currentRoles())) return <PageAccessDenied />;
  const Component = match.page.component;
  return <Component params={match.params} />;
}
