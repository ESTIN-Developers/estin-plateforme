import type { ComponentType } from 'react';
import { Alert, PageHeader, type ModulePage as ShellModulePage } from '@estin/shell-ui';
import { getCurrentUser } from '@estin/identity-web/next';
import { LITAN_PATHS, litanPath } from '../paths';

export type EstinRole = 'student' | 'teacher' | 'department-head' | 'administration';

export interface LitanPageProps {
  params: Record<string, string>;
  roles: readonly string[];
}

export interface LitanModulePage {
  path: string;
  title: string;
  roles: readonly EstinRole[];
  component: ComponentType<LitanPageProps>;
}

interface NavEntry {
  href: string;
  label: string;
  roles?: readonly EstinRole[];
}

const NAV_ENTRIES: readonly NavEntry[] = [
  { href: LITAN_PATHS.home, label: 'Tableau de bord' },
  { href: LITAN_PATHS.catalogue, label: 'Catalogue' },
  { href: LITAN_PATHS.components, label: 'Composants' },
  { href: LITAN_PATHS.loans, label: 'Emprunts' },
  { href: LITAN_PATHS.maintenance, label: 'Maintenance' },
  { href: LITAN_PATHS.requests, label: 'Demandes' },
  { href: LITAN_PATHS.referentials, label: 'Référentiels', roles: ['administration'] },
  { href: LITAN_PATHS.members, label: 'Membres', roles: ['administration'] },
  { href: LITAN_PATHS.audit, label: 'Journal', roles: ['administration'] },
];

function hasAnyRole(userRoles: readonly string[], allowed: readonly string[]): boolean {
  return allowed.some((r) => userRoles.includes(r));
}

export function withSpace(page: LitanModulePage): ShellModulePage {
  const Page = page.component;

  async function LitanSpacePage(props: { params: Record<string, string> }) {
    const user = await getCurrentUser();
    const roles = user?.roles ?? [];
    const allowed = hasAnyRole(roles, page.roles);
    const current = litanPath(page.path);
    const navItems = NAV_ENTRIES.filter((n) => !n.roles || hasAnyRole(roles, n.roles));

    return (
      <>
        {roles.length > 0 && (
          <nav
            aria-label="Navigation du module LITAN"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '0.5rem',
              marginBottom: '1.25rem',
              paddingBottom: '0.75rem',
              borderBottom: '1px solid #e2e8f0',
            }}
          >
            {navItems.map((item) => {
              const active = current === item.href;
              return (
                <a
                  key={item.href}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  style={{
                    padding: '0.35rem 0.75rem',
                    borderRadius: '0.375rem',
                    textDecoration: 'none',
                    fontWeight: active ? 600 : 400,
                    background: active ? '#243043' : 'transparent',
                    color: active ? '#ffffff' : 'inherit',
                  }}
                >
                  {item.label}
                </a>
              );
            })}
          </nav>
        )}
        {allowed ? (
          <Page params={props.params} roles={roles} />
        ) : (
          <>
            <PageHeader title="Vous n'avez pas accès à cette page" />
            <Alert tone="warning">
              {roles.length > 0 ? (
                <>
                  Cette page est réservée à un autre rôle.{' '}
                  <a href={LITAN_PATHS.home}>Revenir à l&apos;accueil LITAN</a>
                </>
              ) : (
                "Votre compte n'a aucun rôle attribué pour le module Matériel LITAN."
              )}
            </Alert>
          </>
        )}
      </>
    );
  }

  return { path: page.path, title: page.title, component: LitanSpacePage };
}
