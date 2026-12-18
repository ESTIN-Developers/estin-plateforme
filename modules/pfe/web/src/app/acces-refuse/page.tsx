import type { Metadata } from 'next';
import { currentSession } from '../../auth/server-session';
import { roleLabel, userOf } from '../../auth/user';
import { ACCESS_DENIED_TITLE, ACCESS_HELP, SPACE_RULE } from '../../frame/access-denied';
import { PublicFrame } from '../../frame/public-frame';
import { StateBlock } from '../../frame/state-block';

export const metadata: Metadata = { title: ACCESS_DENIED_TITLE };

/**
 * Compte ESTIN sans rôle dans la gestion des PFE (ancienne application : `AccesRefuse`). Le menu du
 * compte et le bouton permettent de se déconnecter pour changer de compte.
 */
export default async function AccessDeniedPage() {
  const session = await currentSession();
  const user = session ? userOf(session) : undefined;
  return (
    <PublicFrame account={user && { name: user.name, role: roleLabel(user.roles) }}>
      <StateBlock
        title="Vous n'avez pas accès à la gestion des PFE"
        actions={
          session ? (
            <form action="/auth/logout" method="post">
              <button type="submit" className="btn btn-primary">
                Se déconnecter
              </button>
            </form>
          ) : (
            <a className="btn btn-primary" href="/connexion">
              Se connecter
            </a>
          )
        }
      >
        <p>
          {user
            ? `Le compte ${user.name} n'a aucun rôle dans la gestion des projets de fin d'études.`
            : "Cette page est réservée aux comptes de l'école qui ont un rôle dans la gestion des projets de fin d'études."}{' '}
          {SPACE_RULE}
        </p>
        <p>
          {ACCESS_HELP} Vous pouvez aussi vous déconnecter pour vous connecter avec un autre compte.
        </p>
      </StateBlock>
    </PublicFrame>
  );
}
