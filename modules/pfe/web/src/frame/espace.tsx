import { NavToggle } from '@estin/pfe-frontend/ui';
import type { ReactNode } from 'react';
import { SPACE_LABEL, roleLabel, type SessionUser, type SpaceKind } from '../auth/user';
import { AccountMenu } from './account-menu';
import { Brand } from './brand';
import { HOME_HREF, NOTIFICATIONS_HREF, type MenuEntry } from './menu';
import { NavLinks, NotificationsLink } from './nav-links';

/** Id du menu de l'espace, commandé par le bouton « Menu » d'un écran étroit. */
const NAV_ID = 'app-nav';

/**
 * Coquille d'un espace (ancienne application : `Espace`) : lien d'évitement, en-tête bleu PFE
 * (marque, avis non lus, menu du compte), menu de gauche du rôle avec ses nombres, contenu. Sur un
 * écran étroit, le menu de gauche devient un panneau sous l'en-tête, ouvert par le bouton « Menu »
 * (dernier de l'en-tête : Tab mène de lui à la première entrée du menu), sur un voile qui couvre
 * la page : un toucher dessus ferme seulement le menu.
 */
export function Espace({
  space,
  user,
  menu,
  unread,
  children,
}: {
  space: SpaceKind;
  user: SessionUser;
  menu: MenuEntry[];
  unread: number | undefined;
  children: ReactNode;
}) {
  const label = SPACE_LABEL[space];
  return (
    <>
      <a className="skip" href="#main">
        Aller au contenu
      </a>
      <header className="app-header">
        <Brand href={HOME_HREF} />
        <span className="who">
          <NotificationsLink href={NOTIFICATIONS_HREF} home={HOME_HREF} unread={unread} />
          <AccountMenu name={user.name} role={roleLabel(user.roles)} />
          <NavToggle controls={NAV_ID} />
        </span>
      </header>
      <div className="app-body">
        {/* Écran étroit : le <nav> ouvert est un voile sur la page, le menu est dans son panneau */}
        <nav className="app-nav" id={NAV_ID} aria-label={label}>
          <div className="app-nav-panel">
            <p className="role">{label}</p>
            <NavLinks links={menu} home={HOME_HREF} />
          </div>
        </nav>
        {/* Cible du lien d'évitement : focalisable, pour que le focus y arrive vraiment */}
        <main className="app-main" id="main" tabIndex={-1}>
          {children}
        </main>
      </div>
    </>
  );
}
