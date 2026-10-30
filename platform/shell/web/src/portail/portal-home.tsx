import Link from 'next/link';
import {
  ANNOUNCEMENTS,
  LOGIN_HREF,
  formatDate,
  type Announcement,
  type PortalEntry,
} from './catalogue';
import { PortalIconSvg } from './icons';

function entryHref(entry: PortalEntry): string {
  return entry.available ? `/${entry.id}` : `#module-${entry.id}`;
}

function SectionTitle({ id, children }: { id: string; children: string }) {
  return (
    <h2 id={id} className="portal-section-title">
      {children}
    </h2>
  );
}

/** Page d'accueil du portail : bannière de connexion, accès rapides, modules, annonces. */
export function PortalHome({
  entries,
  announcements = ANNOUNCEMENTS,
}: {
  entries: PortalEntry[];
  announcements?: Announcement[];
}) {
  return (
    <>
      <section className="portal-hero" aria-labelledby="portail-titre">
        <div className="portal-container">
          <h1 id="portail-titre" className="portal-hero__title">
            Votre espace numérique à l&apos;ESTIN
          </h1>
          <p className="portal-hero__lead">
            Scolarité, emploi du temps, stages et PFE réunis en un seul endroit, avec votre compte
            ESTIN.
          </p>
          <div className="portal-hero__actions">
            <Link href={LOGIN_HREF} className="portal-button portal-button--accent">
              Se connecter avec le compte ESTIN
            </Link>
            <Link href="#modules" className="portal-button portal-button--outline">
              Voir les modules
            </Link>
          </div>
        </div>
      </section>

      <nav className="portal-quick" aria-label="Accès rapides">
        <ul className="portal-container portal-quick__list">
          {entries.map((entry) => (
            <li key={entry.id}>
              <Link href={entryHref(entry)} className="portal-quick__link">
                <PortalIconSvg name={entry.icon} />
                {entry.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <div className="portal-container portal-columns">
        <section aria-labelledby="modules">
          <SectionTitle id="modules">Modules de la plateforme</SectionTitle>
          <ul className="portal-cards">
            {entries.map((entry) => (
              <li key={entry.id} id={`module-${entry.id}`} className="portal-card">
                <div className="portal-card__head">
                  <h3 className="portal-card__title">
                    {entry.available ? (
                      <Link href={`/${entry.id}`}>{entry.label}</Link>
                    ) : (
                      entry.label
                    )}
                  </h3>
                  <span className={`portal-badge portal-badge--${entry.available ? 'ok' : 'soon'}`}>
                    {entry.available ? 'Disponible' : 'Bientôt'}
                  </span>
                </div>
                <p className="portal-card__text">{entry.description}</p>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="annonces">
          <SectionTitle id="annonces">Annonces</SectionTitle>
          <ul className="portal-news">
            {announcements.map((item) => (
              <li key={`${item.date}-${item.title}`} className="portal-card">
                <time className="portal-news__date" dateTime={item.date}>
                  {formatDate(item.date)}
                </time>
                <h3 className="portal-card__title">{item.title}</h3>
                <p className="portal-card__text">{item.summary}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="portal-container portal-help" aria-labelledby="aide">
        <SectionTitle id="aide">Aide</SectionTitle>
        <p>
          Connectez-vous avec l&apos;identifiant et le mot de passe de votre compte ESTIN. Un module
          marqué « Bientôt » est en cours de développement par son équipe et apparaîtra ici dès
          qu&apos;il sera branché.
        </p>
      </section>
    </>
  );
}
