import type { ReactNode } from 'react';
import { ACCOUNT_MANAGER_ROLES } from '@estin/identity-core';
import { getCurrentUser } from '@estin/identity-web/next';
import { LogoutButton } from '@estin/identity-web/components';
import { ShellFrame } from '../../components/shell-frame';
import { navigation } from '../../modules';

/** Mise en page des pages de modules : en-tête, menu des modules, contenu. */
export default async function ShellLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  const canManageAccounts =
    user !== undefined && ACCOUNT_MANAGER_ROLES.some((role) => user.roles.includes(role));
  const headerActions = user ? (
    <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
      <a href="/espace">{user.name}</a>
      {canManageAccounts && <a href="/administration/comptes">Comptes</a>}
      <LogoutButton />
    </div>
  ) : (
    <a href="/connexion">Se connecter</a>
  );
  return (
    <ShellFrame navigation={navigation()} headerActions={headerActions}>
      {children}
    </ShellFrame>
  );
}
