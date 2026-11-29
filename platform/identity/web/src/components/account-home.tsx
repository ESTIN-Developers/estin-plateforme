import { PageHeader } from '@estin/shell-ui';
import { ROLE_LABELS, type AuthenticatedUser } from '@estin/identity-core';
import { LogoutButton } from './logout-button';

export interface AccountHomeProps {
  user: AuthenticatedUser;
  /** Route de déconnexion ; par défaut `/deconnexion`. */
  logoutAction?: string;
}

/** Page d'accueil de l'espace personnel (A1-01) : nom, adresse et rôles de l'utilisateur connecté. */
export function AccountHome({ user, logoutAction }: AccountHomeProps) {
  const roles = user.roles.map((role) => ROLE_LABELS[role]);
  return (
    <section className="identity-account-home">
      <PageHeader
        title={`Bienvenue, ${user.name}`}
        description="Votre espace sur la plateforme ESTIN."
        actions={<LogoutButton {...(logoutAction ? { action: logoutAction } : {})} />}
      />
      <dl className="identity-account-home__details">
        <dt>Nom</dt>
        <dd>{user.name}</dd>
        <dt>Adresse électronique</dt>
        <dd>{user.email ?? '—'}</dd>
        <dt>Identifiant ESTIN</dt>
        <dd>{user.personId}</dd>
        <dt>{roles.length > 1 ? 'Rôles' : 'Rôle'}</dt>
        <dd>{roles.length > 0 ? roles.join(', ') : 'Aucun rôle attribué'}</dd>
      </dl>
    </section>
  );
}
