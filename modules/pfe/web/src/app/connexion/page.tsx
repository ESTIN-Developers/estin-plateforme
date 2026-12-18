import type { Metadata } from 'next';
import type { LoginFailure } from '../../auth/login-flow';
import { safeReturnTo } from '../../auth/return-to';
import { PublicFrame } from '../../frame/public-frame';

export const metadata: Metadata = { title: 'Connexion' };

interface Banner {
  kind: 'info' | 'warn';
  label: string;
  title: string;
  text: string;
}

const FAILURES: Record<LoginFailure, Banner> = {
  etat: {
    kind: 'warn',
    label: 'Connexion interrompue',
    title: 'La connexion n’a pas abouti',
    text: 'La demande a expiré ou a été interrompue. Recommencez la connexion.',
  },
  refus: {
    kind: 'warn',
    label: 'Connexion refusée',
    title: 'Le service d’identité de l’école a refusé la connexion',
    text: 'Recommencez. Si le refus persiste, adressez-vous au service informatique de l’école.',
  },
  indisponible: {
    kind: 'warn',
    label: 'Service indisponible',
    title: 'Le service d’identité de l’école ne répond pas',
    text: 'Réessayez dans quelques instants.',
  },
};

const SESSION_REQUIRED: Banner = {
  kind: 'info',
  label: 'Information',
  title: 'Connectez-vous pour continuer',
  text: 'Cette page est réservée aux comptes de l’école. Vous y reviendrez après la connexion.',
};

/** Le parcours du PFE (ancienne page de connexion). */
const JOURNEY: [string, string][] = [
  [
    'Les enseignants proposent leurs sujets',
    'Deux ou trois chacun, vérifiés par la scolarité avant publication',
  ],
  ['Les étudiants candidatent', "Jusqu'à trois sujets, avec un message pour l'encadrant"],
  ["L'encadrant choisit", "L'affectation est enregistrée et l'étudiant prévenu"],
  ['Le dossier se complète', 'Autorisation de soutenance, mémoire final, rapport de plagiat'],
  ['La soutenance est programmée', 'Salle, créneau et jury de trois enseignants'],
  ['Le rapport est déposé', 'Le dossier est archivé'],
];

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * Connexion avec le compte de l'école (Keycloak, P1) : pas de mot de passe ici, le bouton ouvre la
 * page de connexion de l'école (`/auth/login`), qui ramène ensuite à la page demandée (`returnTo`).
 */
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const returnTo = safeReturnTo(first(params['returnTo']));
  const failure = first(params['erreur']);
  const banner =
    failure && Object.hasOwn(FAILURES, failure)
      ? FAILURES[failure as LoginFailure]
      : returnTo
        ? SESSION_REQUIRED
        : undefined;
  const loginHref = returnTo ? `/auth/login?${new URLSearchParams({ returnTo })}` : '/auth/login';

  return (
    <PublicFrame bare>
      <div className="login-wrap">
        <div className="login-form">
          {/* Téléphone : le sous-titre dessiné dans le logo serait illisible (7 px) ; logo court et
              sous-titre en texte. Le texte double le nom du logo : masqué aux lecteurs d'écran. */}
          <picture>
            <source
              media="(max-width: 600px)"
              srcSet="/logos/pfe-logo-court.svg"
              width={200}
              height={63}
            />
            <img
              className="login-logo"
              src="/logos/pfe-logo.svg"
              alt="PFE, plateforme de gestion des projets de fin d'études"
              width={260}
              height={83}
              fetchPriority="high"
            />
          </picture>
          <p className="login-tagline" aria-hidden="true">
            Plateforme de gestion des projets de fin d’études
          </p>
          <h1 className="page-title" tabIndex={-1}>
            Se connecter
          </h1>
          <p className="lead" style={{ marginBottom: 32 }}>
            Avec le compte de l&apos;école, le même pour toutes les applications de la plateforme
            ESTIN.
          </p>
          {banner && (
            <div
              className={`banner ${banner.kind === 'info' ? '' : banner.kind}`}
              role={banner.kind === 'warn' ? 'alert' : 'region'}
              aria-label={banner.label}
            >
              <div className="banner-h">{banner.label}</div>
              <div className="banner-b">
                <h2>{banner.title}</h2>
                <p>{banner.text}</p>
              </div>
            </div>
          )}
          <a className="btn btn-primary" href={loginHref}>
            Se connecter avec le compte ESTIN
          </a>
          <p className="hint" style={{ marginTop: 24 }}>
            Vous saisirez votre identifiant et votre mot de passe sur la page de connexion de
            l&apos;école, puis vous reviendrez ici. Aucun mot de passe n&apos;est demandé par cette
            application.
          </p>
        </div>
        <aside className="login-side" aria-label="Le parcours du PFE">
          <h2 className="item-title" style={{ marginBottom: 16 }}>
            Le parcours du PFE sur la plateforme
          </h2>
          <ol>
            {JOURNEY.map(([step, detail]) => (
              <li key={step}>
                <span>
                  <b>{step}</b>
                  {detail}
                </span>
              </li>
            ))}
          </ol>
        </aside>
      </div>
    </PublicFrame>
  );
}
