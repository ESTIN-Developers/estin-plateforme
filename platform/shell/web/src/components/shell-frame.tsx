'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { AppShell, type LinkComponent, type NavItem } from '@estin/shell-ui';

const NextLink: LinkComponent = ({ href, children, ...props }) => (
  <Link href={href} {...props}>
    {children}
  </Link>
);

/** Partie interactive de la mise en page : entrée de menu active, navigation sans rechargement. */
export function ShellFrame({
  navigation,
  headerActions,
  children,
}: {
  navigation: NavItem[];
  /** Zone utilisateur de l'en-tête (nom, déconnexion), rendue par le serveur. */
  headerActions?: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();
  return (
    <AppShell
      appName="Plateforme ESTIN"
      navigation={navigation}
      currentPath={pathname}
      linkComponent={NextLink}
      headerActions={headerActions}
    >
      {children}
    </AppShell>
  );
}
