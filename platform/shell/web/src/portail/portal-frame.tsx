import Link from 'next/link';
import type { ReactNode } from 'react';
import { LOGIN_HREF, OFFICIAL_SITE_URL } from './catalogue';

/**
 * Logotype texte « ESTIN » (E rouge). Le logo officiel n'est pas repris faute de licence connue ;
 * il remplacera ce composant quand l'école le fournira.
 */
export function Logotype() {
  return (
    <span className="portal-logotype">
      <span className="portal-logotype__mark" aria-hidden="true">
        <span className="portal-logotype__e">E</span>STIN
      </span>
      <span className="portal-logotype__sub">Plateforme intégrée</span>
      <span className="ds-visually-hidden">ESTIN — Plateforme intégrée</span>
    </span>
  );
}

const NAV = [
  { href: '/', label: 'Accueil' },
  { href: '/#modules', label: 'Modules' },
  { href: '/#annonces', label: 'Annonces' },
  { href: '/#aide', label: 'Aide' },
];

/** Mise en page publique : bandeau, en-tête aux couleurs de l'ESTIN, pied de page. */
export function PortalFrame({ children }: { children: ReactNode }) {
  return (
    <div className="portal">
      <a className="ds-skip-link" href="#contenu">
        Aller au contenu
      </a>
      <div className="portal-topbar">
        <div className="portal-container portal-topbar__inner">
          <span>Plateforme intégrée de l&apos;ESTIN — Amizour, Béjaïa</span>
          <a href={OFFICIAL_SITE_URL} rel="noopener" target="_blank">
            Site officiel de l&apos;école
            <span className="ds-visually-hidden"> (nouvel onglet)</span>
          </a>
        </div>
      </div>
      <header className="portal-header">
        <div className="portal-container portal-header__inner">
          <Link href="/" className="portal-header__brand">
            <Logotype />
          </Link>
          <nav aria-label="Navigation du portail">
            <ul className="portal-nav">
              {NAV.map((item) => (
                <li key={item.href}>
                  <Link href={item.href}>{item.label}</Link>
                </li>
              ))}
            </ul>
          </nav>
          <Link href={LOGIN_HREF} className="portal-button portal-button--accent">
            Se connecter
          </Link>
        </div>
      </header>
      <main id="contenu" tabIndex={-1}>
        {children}
      </main>
      <footer className="portal-footer">
        <div className="portal-container portal-footer__grid">
          <div>
            <p className="portal-footer__title">ESTIN</p>
            <p>
              École supérieure en sciences et technologies de l&apos;informatique et du numérique —
              Amizour, Béjaïa.
            </p>
          </div>
          <div>
            <p className="portal-footer__title">Plateforme</p>
            <ul>
              <li>
                <Link href="/#modules">Modules</Link>
              </li>
              <li>
                <Link href={LOGIN_HREF}>Connexion</Link>
              </li>
              <li>
                <Link href="/#aide">Aide</Link>
              </li>
            </ul>
          </div>
          <div>
            <p className="portal-footer__title">Données personnelles</p>
            <p>
              Environnement de développement : toutes les données affichées sont fictives (loi
              18-07).
            </p>
          </div>
        </div>
        <p className="portal-container portal-footer__legal">
          Plateforme intégrée de l&apos;ESTIN — projet pédagogique, 2026.
        </p>
      </footer>
    </div>
  );
}
