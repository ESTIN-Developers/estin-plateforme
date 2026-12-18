import type { ReactNode } from 'react';
import { AccountMenu } from './account-menu';
import { Brand } from './brand';

/**
 * Coquille hors des espaces (ancienne application : `Public`) : connexion, accès refusé, page
 * introuvable. Le menu du compte n'y paraît que si une session est ouverte (pour se déconnecter et
 * changer de compte). `bare` : contenu sans les marges de `.app-main` (page de connexion). Même
 * lien d'évitement que dans les espaces, vers un contenu focalisable.
 */
export function PublicFrame({
  children,
  bare,
  account,
}: {
  children: ReactNode;
  bare?: boolean;
  account?: { name: string; role?: string };
}) {
  return (
    <>
      <a className="skip" href="#main">
        Aller au contenu
      </a>
      <header className="app-header">
        <Brand href="/" />
        <span className="who">
          <span className="me">Projets de fin d’études</span>
          {account && <AccountMenu name={account.name} role={account.role} />}
        </span>
      </header>
      <main id="main" className={bare ? undefined : 'app-main'} tabIndex={-1}>
        {children}
      </main>
    </>
  );
}
