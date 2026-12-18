'use client';

import { useUnreadNotifications } from '@estin/pfe-frontend/ui';
import { usePathname } from 'next/navigation';
import type { MenuEntry } from './menu';

/** Entrée active : l'accueil seulement sur lui-même, les autres aussi sur leurs sous-pages. */
export function isActive(href: string, pathname: string, home: string): boolean {
  const path = href.split('?')[0] ?? href;
  return path === home ? pathname === path : pathname === path || pathname.startsWith(`${path}/`);
}

/**
 * Menu de gauche (ancienne application : `NavLiens`) : l'entrée de la page courante porte
 * `aria-current="page"`. Liens simples (rechargement complet), comme les liens des pages du module.
 */
export function NavLinks({ links, home }: { links: MenuEntry[]; home: string }) {
  const pathname = usePathname();
  return (
    <>
      {links.map((link) => (
        <a
          key={link.href}
          href={link.href}
          aria-current={isActive(link.href, pathname, home) ? 'page' : undefined}
        >
          {link.label}
          {link.count ? (
            <span className="count">
              {link.count}
              {link.countLabel && <span className="vh"> {link.countLabel}</span>}
            </span>
          ) : null}
        </a>
      ))}
    </>
  );
}

/**
 * Lien « Avis » de l'en-tête, avec le nombre d'avis non lus ; `aria-current="page"` sur la page des
 * avis (et ses sous-pages), comme les entrées du menu. Le nombre rendu par le serveur suit ensuite
 * les avis marqués comme lus sur la page des avis, sans rechargement (N3-1).
 */
export function NotificationsLink({
  href,
  home,
  unread,
}: {
  href: string;
  home: string;
  unread: number | undefined;
}) {
  const pathname = usePathname();
  const count = useUnreadNotifications(unread);
  return (
    <a
      className="avis"
      href={href}
      aria-current={isActive(href, pathname, home) ? 'page' : undefined}
    >
      Avis
      {count ? (
        <span className="count">
          {count}
          <span className="vh"> {count > 1 ? 'non lus' : 'non lu'}</span>
        </span>
      ) : null}
    </a>
  );
}
