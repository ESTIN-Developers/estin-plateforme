import type { ComponentType, ReactNode } from 'react';

export interface NavItem {
  href: string;
  label: string;
}

/** Composant de lien injecté par l'application (ex. `next/link`), pour une navigation sans rechargement. */
export type LinkComponent = ComponentType<{
  href: string;
  className?: string;
  'aria-current'?: 'page';
  children: ReactNode;
}>;

const DefaultLink: LinkComponent = ({ children, ...props }) => <a {...props}>{children}</a>;

export interface AppShellProps {
  appName: string;
  navigation: NavItem[];
  /** Chemin courant, pour signaler l'entrée active du menu. */
  currentPath: string;
  /** Zone à droite de l'en-tête (utilisateur connecté, déconnexion). */
  headerActions?: ReactNode;
  linkComponent?: LinkComponent;
  children: ReactNode;
}

/** Mise en page de la coque : en-tête, menu des modules, contenu principal. */
export function AppShell({
  appName,
  navigation,
  currentPath,
  headerActions,
  linkComponent: Link = DefaultLink,
  children,
}: AppShellProps) {
  return (
    <div className="ds-app-shell">
      <a className="ds-skip-link" href="#contenu">
        Aller au contenu
      </a>
      <header className="ds-app-shell__header">
        <Link href="/" className="ds-app-shell__brand">
          {appName}
        </Link>
        {headerActions && <div>{headerActions}</div>}
      </header>
      <nav className="ds-app-shell__nav" aria-label="Menu principal">
        <p className="ds-app-shell__nav-title">Modules</p>
        <ul>
          {navigation.map((item) => (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={isActive(item.href, currentPath) ? 'page' : undefined}
              >
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <main id="contenu" className="ds-app-shell__main" tabIndex={-1}>
        {children}
      </main>
    </div>
  );
}

export function isActive(href: string, currentPath: string): boolean {
  if (href === '/') return currentPath === '/';
  return currentPath === href || currentPath.startsWith(`${href}/`);
}

export interface PageHeaderProps {
  /** Titre de la page (un seul `h1` par page). */
  title: string;
  description?: string;
  /** Boutons d'action de la page, à droite du titre. */
  actions?: ReactNode;
}

export function PageHeader({ title, description, actions }: PageHeaderProps) {
  return (
    <div className="ds-page-header">
      <div>
        <h1 className="ds-page-header__title">{title}</h1>
        {description && <p className="ds-page-header__description">{description}</p>}
      </div>
      {actions && <div className="ds-page-header__actions">{actions}</div>}
    </div>
  );
}
